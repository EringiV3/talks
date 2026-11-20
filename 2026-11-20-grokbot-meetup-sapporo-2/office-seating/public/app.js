const STATUS_LABELS = {
  occupied: "出社中",
  meeting: "会議中",
  away: "離席中",
  available: "空席",
};

const state = {
  seats: [],
  storage: "memory",
  zone: "all",
  query: "",
  editingCode: null,
};

const els = {
  storageBadge: document.getElementById("storage-badge"),
  statTotal: document.getElementById("stat-total"),
  statOccupied: document.getElementById("stat-occupied"),
  statBusy: document.getElementById("stat-busy"),
  statAvailable: document.getElementById("stat-available"),
  zoneFilters: document.getElementById("zone-filters"),
  searchInput: document.getElementById("search-input"),
  floorMap: document.getElementById("floor-map"),
  resetBtn: document.getElementById("reset-btn"),
  dialog: document.getElementById("seat-dialog"),
  form: document.getElementById("seat-form"),
  dialogZone: document.getElementById("dialog-zone"),
  dialogTitle: document.getElementById("dialog-title"),
  dialogCloseBtn: document.getElementById("dialog-close-btn"),
  cancelBtn: document.getElementById("cancel-btn"),
  clearSeatBtn: document.getElementById("clear-seat-btn"),
  inputStatus: document.getElementById("input-status"),
  inputName: document.getElementById("input-name"),
  inputDept: document.getElementById("input-dept"),
  inputNote: document.getElementById("input-note"),
  toast: document.getElementById("toast"),
};

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("is-visible"), 2400);
}

// Fallback light-dismiss for browsers without native <dialog closedby="any"> support (e.g. Safari)
if (!("closedBy" in HTMLDialogElement.prototype)) {
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  els.dialog.addEventListener("pointerdown", (e) => {
    pressedOutside = isOutside(e, els.dialog);
  });
  els.dialog.addEventListener("pointerup", (e) => {
    if (pressedOutside && isOutside(e, els.dialog)) {
      els.dialog.close();
    }
  });
}

els.dialog.addEventListener("close", () => {
  els.dialog.returnValue = "";
  state.editingCode = null;
});

function renderStorageBadge() {
  const isPg = state.storage === "postgres";
  els.storageBadge.textContent = isPg ? "PostgreSQL 接続中" : "ローカルメモリモード";
  els.storageBadge.classList.toggle("is-postgres", isPg);
}

function renderStats() {
  const total = state.seats.length;
  const occupied = state.seats.filter((s) => s.status === "occupied").length;
  const busy = state.seats.filter((s) => s.status === "meeting" || s.status === "away").length;
  const available = state.seats.filter((s) => s.status === "available").length;

  els.statTotal.textContent = String(total);
  els.statOccupied.textContent = String(occupied);
  els.statBusy.textContent = String(busy);
  els.statAvailable.textContent = String(available);
}

function createSeatCard(seat) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `seat-card status-${seat.status}`;
  btn.addEventListener("click", () => openSeatDialog(seat));

  const top = document.createElement("div");
  top.className = "seat-top";

  const code = document.createElement("span");
  code.className = "seat-code";
  code.textContent = seat.code;

  const pill = document.createElement("span");
  pill.className = `status-pill ${seat.status}`;
  pill.textContent = STATUS_LABELS[seat.status] || seat.status;

  top.append(code, pill);

  const name = document.createElement("div");
  name.className = "seat-name";
  name.textContent = seat.occupant_name || "クリックして着席";

  const dept = document.createElement("div");
  dept.className = "seat-dept";
  dept.textContent = seat.department || (seat.status === "available" ? "フリーアドレス席" : "部署未設定");

  btn.append(top, name, dept);

  if (seat.note) {
    const note = document.createElement("div");
    note.className = "seat-note";
    note.textContent = seat.note;
    btn.append(note);
  }

  return btn;
}

function renderFloorMap() {
  const q = state.query.trim().toLowerCase();
  const filtered = state.seats.filter((seat) => {
    if (state.zone !== "all" && seat.zone !== state.zone) return false;
    if (!q) return true;
    return (
      seat.code.toLowerCase().includes(q) ||
      seat.occupant_name.toLowerCase().includes(q) ||
      seat.department.toLowerCase().includes(q) ||
      seat.note.toLowerCase().includes(q)
    );
  });

  els.floorMap.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "条件に一致する座席が見つかりませんでした。";
    els.floorMap.append(empty);
    return;
  }

  const zones = [...new Set(filtered.map((s) => s.zone))];
  for (const zone of zones) {
    const zoneSeats = filtered.filter((s) => s.zone === zone);
    const availCount = zoneSeats.filter((s) => s.status === "available").length;

    const section = document.createElement("section");
    section.className = "zone-section";

    const header = document.createElement("div");
    header.className = "zone-header";

    const title = document.createElement("h2");
    title.className = "zone-title";
    title.textContent = zone;

    const meta = document.createElement("span");
    meta.className = "zone-meta";
    meta.textContent = `空席 ${availCount} / ${zoneSeats.length}`;

    header.append(title, meta);

    const grid = document.createElement("div");
    grid.className = "seat-grid";
    for (const seat of zoneSeats) {
      grid.append(createSeatCard(seat));
    }

    section.append(header, grid);
    els.floorMap.append(section);
  }
}

function toggleInputsByStatus() {
  const isAvailable = els.inputStatus.value === "available";
  els.inputName.disabled = isAvailable;
  els.inputDept.disabled = isAvailable;
  els.inputNote.disabled = isAvailable;
}

function openSeatDialog(seat) {
  state.editingCode = seat.code;
  els.dialogZone.textContent = `${seat.zone}  ·  ${seat.code}`;
  els.dialogTitle.textContent = seat.occupant_name
    ? `${seat.code}（${seat.occupant_name}）を編集`
    : `${seat.code} に着席・登録`;
  els.inputStatus.value = seat.status === "available" ? "occupied" : seat.status;
  els.inputName.value = seat.occupant_name;
  els.inputDept.value = seat.department;
  els.inputNote.value = seat.note;
  toggleInputsByStatus();
  els.dialog.showModal();
}

async function readJson(res, fallback) {
  if (res.status === 401) {
    throw new Error("サインインが必要です");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || fallback);
  }
  return res.json();
}

async function fetchSeats() {
  const res = await fetch("/api/seats");
  const data = await readJson(res, "座席データの読み込みに失敗しました");
  state.seats = data.seats;
  state.storage = data.storage;
  renderStorageBadge();
  renderStats();
  renderFloorMap();
}

async function saveSeat(code, payload) {
  const res = await fetch(`/api/seats/${encodeURIComponent(code)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await readJson(res, "更新に失敗しました");
  const idx = state.seats.findIndex((s) => s.code === code);
  if (idx !== -1) state.seats[idx] = data.seat;
  state.storage = data.storage;
  renderStorageBadge();
  renderStats();
  renderFloorMap();
}

els.inputStatus.addEventListener("change", toggleInputsByStatus);
els.dialogCloseBtn.addEventListener("click", () => els.dialog.close());
els.cancelBtn.addEventListener("click", () => els.dialog.close());

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.editingCode) return;
  const status = els.inputStatus.value;
  if (status !== "available" && !els.inputName.value.trim()) {
    els.inputName.focus();
    showToast("氏名を入力してください");
    return;
  }
  try {
    await saveSeat(state.editingCode, {
      status,
      occupant_name: els.inputName.value,
      department: els.inputDept.value,
      note: els.inputNote.value,
    });
    const code = state.editingCode;
    els.dialog.close();
    showToast(`${code} を更新しました`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "更新に失敗しました");
  }
});

els.clearSeatBtn.addEventListener("click", async () => {
  if (!state.editingCode) return;
  try {
    const code = state.editingCode;
    await saveSeat(code, { status: "available", occupant_name: "", department: "", note: "" });
    els.dialog.close();
    showToast(`${code} を空席にしました`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "更新に失敗しました");
  }
});

els.zoneFilters.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-zone]");
  if (!btn) return;
  state.zone = btn.dataset.zone;
  for (const chip of els.zoneFilters.querySelectorAll(".chip")) {
    chip.classList.toggle("is-active", chip === btn);
  }
  renderFloorMap();
});

els.searchInput.addEventListener("input", (e) => {
  state.query = e.target.value;
  renderFloorMap();
});

els.resetBtn.addEventListener("click", async () => {
  try {
    const res = await fetch("/api/seats/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const data = await readJson(res, "リセットに失敗しました");
    state.seats = data.seats;
    state.storage = data.storage;
    renderStorageBadge();
    renderStats();
    renderFloorMap();
    showToast("座席データを初期状態に戻しました");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "リセットに失敗しました");
  }
});

fetchSeats().catch((error) => {
  showToast(error instanceof Error ? error.message : "座席データの読み込みに失敗しました");
});
