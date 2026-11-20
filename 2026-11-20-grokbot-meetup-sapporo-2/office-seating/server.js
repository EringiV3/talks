import express from "express";
import pg from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const VALID_STATUSES = new Set(["occupied", "meeting", "away", "available"]);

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
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

let pool = null;
let storageMode = "memory";
let memorySeats = cloneDefaultSeats();

function cloneDefaultSeats() {
  const now = new Date().toISOString();
  return DEFAULT_SEATS.map((seat) => ({ ...seat, updated_at: now }));
}

function buildPoolConfig(connectionString) {
  const needsSsl =
    !/localhost|127\.0\.0\.1/.test(connectionString) &&
    !/sslmode=disable/i.test(connectionString);
  return {
    connectionString,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

async function initDatabase() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.log("[office-seating] DATABASE_URL not set; running with in-memory store.");
    return;
  }

  pool = new Pool(buildPoolConfig(dbUrl));
  await pool.query(`
    CREATE TABLE IF NOT EXISTS seats (
      code TEXT PRIMARY KEY,
      zone TEXT NOT NULL,
      occupant_name TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available',
      note TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM seats");
  if (rows[0].count === 0) {
    for (const seat of DEFAULT_SEATS) {
      await pool.query(
        `INSERT INTO seats (code, zone, occupant_name, department, status, note)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (code) DO NOTHING`,
        [seat.code, seat.zone, seat.occupant_name, seat.department, seat.status, seat.note]
      );
    }
  }

  storageMode = "postgres";
  console.log("[office-seating] Connected to PostgreSQL.");
}

async function listSeats() {
  if (storageMode === "postgres") {
    const { rows } = await pool.query(
      "SELECT code, zone, occupant_name, department, status, note, updated_at FROM seats ORDER BY code ASC"
    );
    return rows;
  }
  return memorySeats;
}

async function updateSeat(code, payload) {
  const status = VALID_STATUSES.has(payload.status) ? payload.status : "available";
  const isAvailable = status === "available";
  const occupantName = isAvailable ? "" : String(payload.occupant_name || "").trim().slice(0, 40);
  const department = isAvailable ? "" : String(payload.department || "").trim().slice(0, 40);
  const note = isAvailable ? "" : String(payload.note || "").trim().slice(0, 80);

  if (storageMode === "postgres") {
    const { rows } = await pool.query(
      `UPDATE seats
       SET occupant_name = $2,
           department = $3,
           status = $4,
           note = $5,
           updated_at = NOW()
       WHERE code = $1
       RETURNING code, zone, occupant_name, department, status, note, updated_at`,
      [code, occupantName, department, status, note]
    );
    return rows[0] || null;
  }

  const target = memorySeats.find((s) => s.code === code);
  if (!target) return null;
  target.occupant_name = occupantName;
  target.department = department;
  target.status = status;
  target.note = note;
  target.updated_at = new Date().toISOString();
  return target;
}

async function resetSeats() {
  if (storageMode === "postgres") {
    await pool.query("DELETE FROM seats");
    for (const seat of DEFAULT_SEATS) {
      await pool.query(
        `INSERT INTO seats (code, zone, occupant_name, department, status, note)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [seat.code, seat.zone, seat.occupant_name, seat.department, seat.status, seat.note]
      );
    }
    return listSeats();
  }
  memorySeats = cloneDefaultSeats();
  return memorySeats;
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, storage: storageMode });
});

app.get("/api/seats", async (_req, res) => {
  try {
    const seats = await listSeats();
    res.json({ storage: storageMode, seats });
  } catch (err) {
    console.error("GET /api/seats error:", err);
    res.status(500).json({ error: "座席データの取得に失敗しました" });
  }
});

app.put("/api/seats/:code", async (req, res) => {
  try {
    const code = String(req.params.code || "").trim().toUpperCase();
    const updated = await updateSeat(code, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: "指定された座席が見つかりません" });
    }
    res.json({ storage: storageMode, seat: updated });
  } catch (err) {
    console.error("PUT /api/seats/:code error:", err);
    res.status(500).json({ error: "座席の更新に失敗しました" });
  }
});

app.post("/api/seats/reset", async (_req, res) => {
  try {
    const seats = await resetSeats();
    res.json({ storage: storageMode, seats });
  } catch (err) {
    console.error("POST /api/seats/reset error:", err);
    res.status(500).json({ error: "座席データのリセットに失敗しました" });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`[office-seating] Listening on http://0.0.0.0:${PORT} (storage=${storageMode})`);
    });
  })
  .catch((err) => {
    console.error("[office-seating] Failed to initialize database:", err);
    process.exit(1);
  });
