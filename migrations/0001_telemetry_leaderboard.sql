-- Nikash Tarka: Anonymized Telemetry, Research Dataset, Consent Handshake & Locale Leaderboard

CREATE TABLE IF NOT EXISTS learners (
  subject_id TEXT PRIMARY KEY,
  public_handle TEXT NOT NULL,
  locale_country TEXT NOT NULL DEFAULT 'GLOBAL',
  locale_region TEXT NOT NULL DEFAULT 'UNKNOWN',
  locale_city TEXT NOT NULL DEFAULT 'UNKNOWN',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS telemetry_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  arena TEXT NOT NULL,
  event_type TEXT NOT NULL,
  difficulty TEXT DEFAULT 'medium',
  passed INTEGER DEFAULT 0,
  latency_ms INTEGER DEFAULT 0,
  mistake_tags_json TEXT NOT NULL DEFAULT '[]',
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (subject_id) REFERENCES learners(subject_id)
);

CREATE INDEX IF NOT EXISTS idx_telemetry_subject_time ON telemetry_events(subject_id, created_at);
CREATE INDEX IF NOT EXISTS idx_telemetry_arena_event ON telemetry_events(arena, event_type);

CREATE TABLE IF NOT EXISTS leaderboard_scores (
  subject_id TEXT PRIMARY KEY,
  public_handle TEXT NOT NULL,
  locale_country TEXT NOT NULL DEFAULT 'GLOBAL',
  locale_region TEXT NOT NULL DEFAULT 'UNKNOWN',
  arena1_solved INTEGER NOT NULL DEFAULT 0,
  arena2_solved INTEGER NOT NULL DEFAULT 0,
  arena3_solved INTEGER NOT NULL DEFAULT 0,
  total_runs INTEGER NOT NULL DEFAULT 0,
  telemetry_integrity REAL NOT NULL DEFAULT 0.5,
  breadth_multiplier REAL NOT NULL DEFAULT 0.65,
  pattern_signature TEXT NOT NULL DEFAULT 'INIT',
  final_score REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (subject_id) REFERENCES learners(subject_id)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_global ON leaderboard_scores(final_score DESC);
CREATE INDEX IF NOT EXISTS idx_leaderboard_locale ON leaderboard_scores(locale_country, locale_region, final_score DESC);

CREATE TABLE IF NOT EXISTS consent_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id TEXT NOT NULL,
  requested_by TEXT NOT NULL DEFAULT 'admin',
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  disclosed_profile_json TEXT,
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  responded_at TEXT,
  FOREIGN KEY (subject_id) REFERENCES learners(subject_id)
);

CREATE INDEX IF NOT EXISTS idx_consent_subject_status ON consent_requests(subject_id, status);