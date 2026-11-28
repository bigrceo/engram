-- Engram on Cloudflare D1. The server holds ciphertext, hashes and counters. Never a memory in clear.
CREATE TABLE IF NOT EXISTS vaults (
  id TEXT PRIMARY KEY,            -- sha256("engram/id/v1:"+key)[0..32]
  auth_hash TEXT NOT NULL,        -- sha256(auth)
  code TEXT UNIQUE NOT NULL,      -- referral code
  ref TEXT,                       -- referrer vault id
  ref_paid INTEGER DEFAULT 0,
  wallet TEXT,
  paused TEXT DEFAULT '[]',       -- apps that may not read
  agent INTEGER DEFAULT 0,        -- created through the paid agent API
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
  vault TEXT NOT NULL, id TEXT NOT NULL, blob TEXT NOT NULL, h TEXT NOT NULL,
  at INTEGER NOT NULL, deleted INTEGER DEFAULT 0,
  PRIMARY KEY (vault, id)
);
CREATE INDEX IF NOT EXISTS items_at ON items (vault, at);
-- Every write, in order. Sealed into an hourly Merkle root.
CREATE TABLE IF NOT EXISTS writes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  vault TEXT NOT NULL, item TEXT NOT NULL, h TEXT NOT NULL, at INTEGER NOT NULL,
  leaf TEXT NOT NULL, epoch INTEGER, idx INTEGER
);
CREATE INDEX IF NOT EXISTS writes_epoch ON writes (epoch, idx);
CREATE INDEX IF NOT EXISTS writes_vault ON writes (vault, item);
CREATE TABLE IF NOT EXISTS epochs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  root TEXT NOT NULL, count INTEGER NOT NULL, first_seq INTEGER, last_seq INTEGER,
  created_at INTEGER NOT NULL, tx TEXT, block INTEGER, anchored_at INTEGER
);
-- Every read by an app (ChatGPT, Claude, Cursor...). Shown to the owner as their journal.
CREATE TABLE IF NOT EXISTS reads (vault TEXT NOT NULL, app TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS reads_vault ON reads (vault, at);
CREATE INDEX IF NOT EXISTS reads_at ON reads (at);
CREATE TABLE IF NOT EXISTS days (vault TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (vault, day));
-- Points ledger. week = Monday of the payout week (New York), "2026-11-30".
CREATE TABLE IF NOT EXISTS points (vault TEXT NOT NULL, week TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS points_week ON points (week, vault);
CREATE INDEX IF NOT EXISTS points_vault ON points (vault, at);
CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, png BLOB NOT NULL, title TEXT, sub TEXT, ip TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS cards_ip ON cards (ip, created_at);
CREATE TABLE IF NOT EXISTS payouts (week TEXT NOT NULL, vault TEXT NOT NULL, wallet TEXT NOT NULL, points INTEGER NOT NULL, amount TEXT NOT NULL, tx TEXT, at INTEGER);
-- x402: signed USDG authorizations, verified by simulation at call time, settled on-chain in batches.
CREATE TABLE IF NOT EXISTS x402 (nonce TEXT PRIMARY KEY, payer TEXT NOT NULL, value TEXT NOT NULL, auth TEXT NOT NULL, resource TEXT NOT NULL, at INTEGER NOT NULL, tx TEXT);
CREATE TABLE IF NOT EXISTS ctr (k TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS wk (vault TEXT NOT NULL, week TEXT NOT NULL, pts INTEGER NOT NULL, PRIMARY KEY (vault, week));
CREATE INDEX IF NOT EXISTS wk_rank ON wk (week, pts);
CREATE INDEX IF NOT EXISTS vaults_ref ON vaults (ref);
-- Small key/value state (indexer cursor, block clock, operator status).
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- The agent economy lives in the Durable Object's memory, saved as JSON blocks in `blobs` (see src/economy.js).
CREATE TABLE IF NOT EXISTS blobs (k TEXT PRIMARY KEY, v TEXT NOT NULL);
