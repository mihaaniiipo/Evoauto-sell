const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const config = require("./config");

const dbFile = path.resolve(config.dbPath);
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const db = new Database(dbFile);
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  ign TEXT NOT NULL,
  edition TEXT NOT NULL,
  ltc_address TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  ign TEXT NOT NULL,
  edition TEXT NOT NULL,
  amount_m INTEGER NOT NULL,
  estimated_usd REAL NOT NULL,
  ltc_address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_ADMIN',
  txid TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, id DESC);
`);

const statements = {
  getProfile: db.prepare("SELECT * FROM profiles WHERE user_id = ?"),
  saveProfile: db.prepare(`
    INSERT INTO profiles (user_id, ign, edition, ltc_address, updated_at)
    VALUES (@user_id, @ign, @edition, @ltc_address, @updated_at)
    ON CONFLICT(user_id) DO UPDATE SET ign = excluded.ign, edition = excluded.edition,
      ltc_address = excluded.ltc_address, updated_at = excluded.updated_at`),
  createOrder: db.prepare(`
    INSERT INTO orders (user_id, ign, edition, amount_m, estimated_usd, ltc_address, created_at)
    VALUES (@user_id, @ign, @edition, @amount_m, @estimated_usd, @ltc_address, @created_at)`),
  getOrder: db.prepare("SELECT * FROM orders WHERE id = ?"),
  getUserOrders: db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 10"),
  reviewOrder: db.prepare(`
    UPDATE orders SET status = @status, reviewed_by = @reviewed_by, reviewed_at = @reviewed_at
    WHERE id = @id AND status = 'PENDING_ADMIN'`),
  markPaid: db.prepare(`
    UPDATE orders SET status = 'PAID', txid = @txid
    WHERE id = @id AND status = 'APPROVED_MANUAL_PAYOUT'`)
};

module.exports = { db, statements };
