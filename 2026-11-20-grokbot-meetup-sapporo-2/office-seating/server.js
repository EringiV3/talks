import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getIdentity } from "./cursor/identity.js";
import { sql, storageMode } from "./lib/db.js";
import { migrate } from "./scripts/migrate.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const VALID_STATUSES = new Set(["occupied", "meeting", "away", "available"]);
const SEAT_CODE = /^[A-C]-[1-4]$/;

const DEFAULT_SEATS = [
  { code: "A-1", zone: "窓際エリア", occupant_name: "まめ太郎", department: "Engineering", status: "occupied", note: "登壇資料の最終確認中" },
  { code: "A-2", zone: "窓際エリア", occupant_name: "佐藤 美咲", department: "Design", status: "occupied", note: "UIデザインレビュー対応" },
  { code: "A-3", zone: "窓際エリア", occupant_name: "", department: "", status: "available", note: "" },
  { code: "A-4", zone: "窓際エリア", occupant_name: "高橋 健太", department: "Engineering", status: "meeting", note: "15:00まで定例MTG" },
  { code: "B-1", zone: "中央エリア", occupant_name: "鈴木 陽子", department: "Product", status: "occupied", note: "Q4ロードマップ整理" },
  { code: "B-2", zone: "中央エリア", occupant_name: "", department: "", status: "available", note: "" },
  { code: "B-3", zone: "中央エリア", occupant_name: "伊藤 大輔", department: "Sales", status: "away", note: "外出中（16:30戻り予定）" },
  { code: "B-4", zone: "中央エリア", occupant_name: "渡辺 彩", department: "Operations", status: "occupied", note: "イベント準備中" },
  { code: "C-1", zone: "集中ブース", occupant_name: "中村 陸", department: "Engineering", status: "occupied", note: "リリース作業中（話しかけNG）" },
  { code: "C-2", zone: "集中ブース", occupant_name: "", department: "", status: "available", note: "" },
  { code: "C-3", zone: "集中ブース", occupant_name: "小林 花", department: "Design", status: "meeting", note: "ユーザーインタビュー中" },
  { code: "C-4", zone: "集中ブース", occupant_name: "", department: "", status: "available", note: "" },
];

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

function seatStage(identity) {
  return identity.stage === "preview" ? "preview" : "production";
}

async function listSeats(stage) {
  return sql(
    `SELECT code, zone, occupant_name, department, status, note, updated_at
     FROM seats
     WHERE stage = $1
     ORDER BY code ASC`,
    [stage],
  );
}

async function updateSeat(stage, code, payload) {
  const status = VALID_STATUSES.has(payload.status) ? payload.status : "available";
  const isAvailable = status === "available";
  const occupantName = isAvailable ? "" : String(payload.occupant_name || "").trim().slice(0, 40);
  const department = isAvailable ? "" : String(payload.department || "").trim().slice(0, 40);
  const note = isAvailable ? "" : String(payload.note || "").trim().slice(0, 80);

  if (!isAvailable && occupantName === "") {
    return { error: "name_required" };
  }

  const rows = await sql(
    `UPDATE seats
     SET occupant_name = $3,
         department = $4,
         status = $5,
         note = $6,
         updated_at = NOW()
     WHERE stage = $1 AND code = $2
     RETURNING code, zone, occupant_name, department, status, note, updated_at`,
    [stage, code, occupantName, department, status, note],
  );
  return { seat: rows[0] || null };
}

async function resetSeats(stage) {
  await sql("DELETE FROM seats WHERE stage = $1", [stage]);
  for (const seat of DEFAULT_SEATS) {
    await sql(
      `INSERT INTO seats (stage, code, zone, occupant_name, department, status, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [stage, seat.code, seat.zone, seat.occupant_name, seat.department, seat.status, seat.note],
    );
  }
  return listSeats(stage);
}

async function requireViewer(req, res, next) {
  const identity = await getIdentity(req);
  if (!identity.verified) {
    res.set("Cache-Control", "private, no-store");
    res.status(401).json({ error: "サインインが必要です" });
    return;
  }
  req.viewer = identity;
  res.set("Cache-Control", "private, no-store");
  next();
}

function requireSameOriginJson(req, res, next) {
  const type = String(req.headers["content-type"] || "");
  if (!type.toLowerCase().includes("application/json")) {
    res.status(415).json({ error: "Content-Type: application/json が必要です" });
    return;
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin === "string" && origin !== "") {
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      res.status(403).json({ error: "別オリジンからの更新はできません" });
      return;
    }
    if (typeof host === "string" && originHost !== host) {
      res.status(403).json({ error: "別オリジンからの更新はできません" });
      return;
    }
  }

  next();
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, storage: storageMode() });
});

app.get("/api/seats", requireViewer, async (req, res) => {
  try {
    const seats = await listSeats(seatStage(req.viewer));
    res.json({ storage: storageMode(), seats });
  } catch (err) {
    console.error("GET /api/seats error:", err instanceof Error ? err.message : "unknown");
    res.status(500).json({ error: "座席データの取得に失敗しました" });
  }
});

app.put("/api/seats/:code", requireViewer, requireSameOriginJson, async (req, res) => {
  try {
    const code = String(req.params.code || "").trim().toUpperCase();
    if (!SEAT_CODE.test(code)) {
      res.status(404).json({ error: "指定された座席が見つかりません" });
      return;
    }
    const updated = await updateSeat(seatStage(req.viewer), code, req.body || {});
    if (updated.error === "name_required") {
      res.status(400).json({ error: "氏名を入力してください" });
      return;
    }
    if (!updated.seat) {
      res.status(404).json({ error: "指定された座席が見つかりません" });
      return;
    }
    res.json({ storage: storageMode(), seat: updated.seat });
  } catch (err) {
    console.error("PUT /api/seats/:code error:", err instanceof Error ? err.message : "unknown");
    res.status(500).json({ error: "座席の更新に失敗しました" });
  }
});

app.post("/api/seats/reset", requireViewer, requireSameOriginJson, async (req, res) => {
  try {
    const seats = await resetSeats(seatStage(req.viewer));
    res.json({ storage: storageMode(), seats });
  } catch (err) {
    console.error("POST /api/seats/reset error:", err instanceof Error ? err.message : "unknown");
    res.status(500).json({ error: "座席データのリセットに失敗しました" });
  }
});

migrate()
  .then(() => sql("SELECT 1"))
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`[office-seating] Listening on http://0.0.0.0:${PORT} (storage=${storageMode()})`);
    });
  })
  .catch((err) => {
    console.error("[office-seating] Failed to start:", err instanceof Error ? err.message : "unknown");
    process.exit(1);
  });
