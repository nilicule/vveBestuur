CREATE TABLE meetings (
  id INTEGER PRIMARY KEY,
  datum TEXT NOT NULL CHECK (datum GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  type TEXT NOT NULL DEFAULT 'bestuur' CHECK (type IN ('bestuur', 'alv')),
  notities TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX meetings_datum ON meetings (datum);

CREATE TABLE meeting_attendees (
  id INTEGER PRIMARY KEY,
  meeting_id INTEGER NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users (id),
  naam_vrij TEXT COLLATE NOCASE,
  CHECK ((user_id IS NULL) <> (naam_vrij IS NULL)),
  UNIQUE (meeting_id, user_id),
  UNIQUE (meeting_id, naam_vrij)
);

CREATE TABLE action_items (
  id INTEGER PRIMARY KEY,
  nummer INTEGER NOT NULL UNIQUE CHECK (nummer > 0),
  titel TEXT NOT NULL CHECK (titel <> ''),
  beschrijving TEXT NOT NULL DEFAULT '',
  prio INTEGER NOT NULL DEFAULT 2 CHECK (prio IN (1, 2)),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'on_hold', 'afgerond')),
  created_at TEXT NOT NULL,
  closed_at TEXT,
  CHECK ((status = 'afgerond') = (closed_at IS NOT NULL))
);
CREATE INDEX action_items_status ON action_items (status);

CREATE TABLE action_item_owners (
  id INTEGER PRIMARY KEY,
  action_item_id INTEGER NOT NULL REFERENCES action_items (id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users (id),
  naam_vrij TEXT COLLATE NOCASE,
  CHECK ((user_id IS NULL) <> (naam_vrij IS NULL)),
  UNIQUE (action_item_id, user_id),
  UNIQUE (action_item_id, naam_vrij)
);
CREATE INDEX action_item_owners_user ON action_item_owners (user_id);

CREATE TABLE action_item_updates (
  id INTEGER PRIMARY KEY,
  action_item_id INTEGER NOT NULL REFERENCES action_items (id) ON DELETE CASCADE,
  meeting_id INTEGER REFERENCES meetings (id) ON DELETE SET NULL,
  datum TEXT NOT NULL,
  tekst TEXT NOT NULL CHECK (tekst <> ''),
  auteur_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  soort TEXT NOT NULL DEFAULT 'tekst' CHECK (soort IN ('tekst', 'toewijzing', 'status')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX action_item_updates_item ON action_item_updates (action_item_id, datum);
CREATE INDEX action_item_updates_meeting ON action_item_updates (meeting_id);
