CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  naam TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  hash_iteraties INTEGER NOT NULL,
  rol TEXT NOT NULL DEFAULT 'lezer' CHECK (rol IN ('admin', 'bestuur', 'lezer')),
  actief INTEGER NOT NULL DEFAULT 1 CHECK (actief IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_used_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expires ON sessions (expires_at);

CREATE TABLE invites (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  soort TEXT NOT NULL CHECK (soort IN ('uitnodiging', 'reset')),
  email TEXT NOT NULL COLLATE NOCASE,
  rol TEXT CHECK (rol IN ('admin', 'bestuur', 'lezer')),
  user_id INTEGER REFERENCES users (id) ON DELETE CASCADE,
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  CHECK (
    (soort = 'uitnodiging' AND rol IS NOT NULL) OR
    (soort = 'reset' AND user_id IS NOT NULL)
  )
);
CREATE INDEX invites_email ON invites (email);

CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  ip TEXT NOT NULL,
  tijdstip INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX login_attempts_email_ip ON login_attempts (email, ip, tijdstip);
CREATE INDEX login_attempts_tijdstip ON login_attempts (tijdstip);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  actie TEXT NOT NULL,
  entiteit TEXT NOT NULL,
  entiteit_id INTEGER,
  details TEXT,
  tijdstip INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX audit_log_entiteit ON audit_log (entiteit, entiteit_id);
