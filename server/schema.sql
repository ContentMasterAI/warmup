-- Everything the network stores. No passwords, no letter text, no subjects.
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  email_key TEXT NOT NULL UNIQUE,      -- sha256 of the canonical address
  name TEXT NOT NULL,
  industry TEXT NOT NULL,
  topics TEXT NOT NULL,                -- JSON array
  languages TEXT NOT NULL,             -- JSON array of two-letter codes
  provider TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,                -- pending | active
  created_at INTEGER NOT NULL,
  last_checkin INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 2,    -- letters per day right now
  max_level INTEGER NOT NULL DEFAULT 20,
  level_day TEXT NOT NULL DEFAULT '',
  credit INTEGER NOT NULL DEFAULT 0,   -- replacement partners owed
  rnd REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS members_rnd ON members(status, rnd);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  a INTEGER NOT NULL,                  -- writes letters 1 and 3
  b INTEGER NOT NULL,                  -- writes letters 2 and 4
  created_at INTEGER NOT NULL,
  day TEXT NOT NULL,
  len INTEGER NOT NULL,                -- 2 or 4 letters in total
  seq INTEGER NOT NULL DEFAULT 0,      -- last letter sent
  due INTEGER NOT NULL,
  status TEXT NOT NULL                 -- open | done | not_started | no_reply | not_delivered | flagged
);
CREATE INDEX IF NOT EXISTS matches_a ON matches(a, created_at);
CREATE INDEX IF NOT EXISTS matches_b ON matches(b, created_at);
CREATE INDEX IF NOT EXISTS matches_due ON matches(status, due);
CREATE TABLE IF NOT EXISTS letters (
  match_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  mid_hash TEXT NOT NULL,              -- sha256 of the Message-ID header
  sent_at INTEGER NOT NULL,
  seen_at INTEGER,
  folder TEXT,                         -- inbox | promotions | spam
  auth TEXT,                           -- what the receiving provider said, e.g. "spf=pass dkim=pass dmarc=pass"
  PRIMARY KEY (match_id, seq)
);
CREATE INDEX IF NOT EXISTS letters_from ON letters(from_id, sent_at);
-- One row per unanswered letter; `at` is when the reply was due. Days are counted, not rows.
CREATE TABLE IF NOT EXISTS strikes (member_id INTEGER NOT NULL, match_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (member_id, match_id));
CREATE TABLE IF NOT EXISTS flags (match_id TEXT NOT NULL, by_id INTEGER NOT NULL, against_id INTEGER NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (match_id, by_id));
CREATE INDEX IF NOT EXISTS flags_against ON flags(against_id, at);
CREATE TABLE IF NOT EXISTS blocked (email_key TEXT PRIMARY KEY, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rate (key TEXT PRIMARY KEY, n INTEGER NOT NULL, day TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS facts (key TEXT PRIMARY KEY, value TEXT NOT NULL);
