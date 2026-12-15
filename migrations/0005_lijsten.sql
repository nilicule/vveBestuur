-- Besluiten, punten voor de volgende ALV en overige besproken punten.
-- Hoort iets bij een vergadering, dan is de datum die van de vergadering.
CREATE TABLE decisions (
  id INTEGER PRIMARY KEY,
  datum TEXT NOT NULL CHECK (datum GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  besluit TEXT NOT NULL CHECK (besluit <> ''),
  meeting_id INTEGER REFERENCES meetings (id) ON DELETE SET NULL,
  auteur_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX decisions_meeting ON decisions (meeting_id);
CREATE INDEX decisions_datum ON decisions (datum);

CREATE TABLE alv_items (
  id INTEGER PRIMARY KEY,
  datum TEXT NOT NULL CHECK (datum GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  punt TEXT NOT NULL CHECK (punt <> ''),
  -- Datum van afhandelen; leeg zolang het punt nog mee moet naar de ALV.
  afgehandeld TEXT CHECK (afgehandeld GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  meeting_id INTEGER REFERENCES meetings (id) ON DELETE SET NULL,
  auteur_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX alv_items_meeting ON alv_items (meeting_id);

CREATE TABLE other_topics (
  id INTEGER PRIMARY KEY,
  datum TEXT NOT NULL CHECK (datum GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  punt TEXT NOT NULL CHECK (punt <> ''),
  ingebracht_door TEXT NOT NULL DEFAULT '',
  meeting_id INTEGER REFERENCES meetings (id) ON DELETE SET NULL,
  auteur_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX other_topics_meeting ON other_topics (meeting_id);

CREATE TABLE other_topic_updates (
  id INTEGER PRIMARY KEY,
  topic_id INTEGER NOT NULL REFERENCES other_topics (id) ON DELETE CASCADE,
  meeting_id INTEGER REFERENCES meetings (id) ON DELETE SET NULL,
  datum TEXT NOT NULL,
  tekst TEXT NOT NULL CHECK (tekst <> ''),
  auteur_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX other_topic_updates_topic ON other_topic_updates (topic_id, datum);
CREATE INDEX other_topic_updates_meeting ON other_topic_updates (meeting_id);

-- Zoekindex, zoals in 0004: rowid = id * 10 + soort.
-- 4 = besluit, 5 = ALV-punt, 6 = overig punt, 7 = update van een overig punt.
CREATE TRIGGER decisions_zoek_nieuw AFTER INSERT ON decisions BEGIN
  INSERT INTO search_index (rowid, type, ref_id, titel, tekst) VALUES (new.id * 10 + 4, 'besluit', new.id, '', new.besluit);
END;
CREATE TRIGGER decisions_zoek_wijzig AFTER UPDATE OF besluit ON decisions BEGIN
  UPDATE search_index SET tekst = new.besluit WHERE rowid = new.id * 10 + 4;
END;
CREATE TRIGGER decisions_zoek_weg AFTER DELETE ON decisions BEGIN
  DELETE FROM search_index WHERE rowid = old.id * 10 + 4;
END;

CREATE TRIGGER alv_items_zoek_nieuw AFTER INSERT ON alv_items BEGIN
  INSERT INTO search_index (rowid, type, ref_id, titel, tekst) VALUES (new.id * 10 + 5, 'alv', new.id, '', new.punt);
END;
CREATE TRIGGER alv_items_zoek_wijzig AFTER UPDATE OF punt ON alv_items BEGIN
  UPDATE search_index SET tekst = new.punt WHERE rowid = new.id * 10 + 5;
END;
CREATE TRIGGER alv_items_zoek_weg AFTER DELETE ON alv_items BEGIN
  DELETE FROM search_index WHERE rowid = old.id * 10 + 5;
END;

CREATE TRIGGER other_topics_zoek_nieuw AFTER INSERT ON other_topics BEGIN
  INSERT INTO search_index (rowid, type, ref_id, titel, tekst) VALUES (new.id * 10 + 6, 'overig', new.id, new.punt, '');
END;
CREATE TRIGGER other_topics_zoek_wijzig AFTER UPDATE OF punt ON other_topics BEGIN
  UPDATE search_index SET titel = new.punt WHERE rowid = new.id * 10 + 6;
END;
CREATE TRIGGER other_topics_zoek_weg AFTER DELETE ON other_topics BEGIN
  DELETE FROM search_index WHERE rowid = old.id * 10 + 6;
END;

CREATE TRIGGER other_topic_updates_zoek_nieuw AFTER INSERT ON other_topic_updates BEGIN
  INSERT INTO search_index (rowid, type, ref_id, titel, tekst) VALUES (new.id * 10 + 7, 'overig_update', new.id, '', new.tekst);
END;
CREATE TRIGGER other_topic_updates_zoek_wijzig AFTER UPDATE OF tekst ON other_topic_updates BEGIN
  UPDATE search_index SET tekst = new.tekst WHERE rowid = new.id * 10 + 7;
END;
CREATE TRIGGER other_topic_updates_zoek_weg AFTER DELETE ON other_topic_updates BEGIN
  DELETE FROM search_index WHERE rowid = old.id * 10 + 7;
END;
