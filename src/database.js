const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const config = require("./config");

const dbPath = config.dbPath;
if (dbPath !== ":memory:") {
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
}

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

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
    estimated_usd TEXT NOT NULL,
    ltc_address TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    reviewed_by TEXT,
    reviewed_at TEXT,
    txid TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
`);

const statements = {
  getProfile: db.prepare("SELECT * FROM profiles WHERE user_id = ?"),
  saveProfile: db.prepare(`
    INSERT INTO profiles(user_id, ign, edition, ltc_address, updated_at)
    VALUES(@user_id, @ign, @edition, @ltc_address, @updated_at)
    ON CONFLICT(user_id) DO UPDATE SET
      ign=excluded.ign,
      edition=excluded.edition,
      ltc_address=excluded.ltc_address,
      updated_at=excluded.updated_at
  `),
  createOrder: db.prepare(`
    INSERT INTO orders(user_id, ign, edition, amount_m, estimated_usd, ltc_address, status, created_at)
    VALUES(@user_id, @ign, @edition, @amount_m, @estimated_usd, @ltc_address, 'PENDING_ADMIN', @created_at)
  `),
  getOrder: db.prepare("SELECT * FROM orders WHERE id = ?"),
  getUserOrders: db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 10"),
  reviewOrder: db.prepare(`
    UPDATE orders SET status=@status, reviewed_by=@reviewed_by, reviewed_at=@reviewed_at
    WHERE id=@id AND status='PENDING_ADMIN'
  `),
  markPaid: db.prepare(`
    UPDATE orders SET status='PAID_MANUALLY', txid=@txid
    WHERE id=@id AND status='APPROVED_MANUAL_PAYOUT'
  `)
};

module.exports = { db, statements };
