-- Trigram vindt ook delen van woorden ("onderhoud" in "Liftonderhoud"); minstens 3 tekens.
CREATE VIRTUAL TABLE search_index USING fts5(
  type UNINDEXED, ref_id UNINDEXED, titel, tekst,
  tokenize = 'trigram remove_diacritics 1'
);

-- Elke bron heeft een vaste rowid: id * 10 + soort. Zo is bijwerken een gerichte actie in plaats
-- van een scan. 1 = actiepunt, 2 = update, 3 = vergadering.
INSERT INTO search_index (rowid, type, ref_id, titel, tekst)
  SELECT id * 10 + 1, 'actiepunt', id, titel, beschrijving FROM action_items;
INSERT INTO search_index (rowid, type, ref_id, titel, tekst)
  SELECT id * 10 + 2, 'update', id, '', tekst FROM action_item_updates;
INSERT INTO search_index (rowid, type, ref_id, titel, tekst)
  SELECT id * 10 + 3, 'vergadering', id, '', notities FROM meetings;

CREATE TRIGGER action_items_zoek_nieuw AFTER INSERT ON action_items BEGIN
  INSERT INTO search_index (rowid, type, ref_id, titel, tekst)
    VALUES (new.id * 10 + 1, 'actiepunt', new.id, new.titel, new.beschrijving);
END;
CREATE TRIGGER action_items_zoek_wijzig AFTER UPDATE OF titel, beschrijving ON action_items BEGIN
  UPDATE search_index SET titel = new.titel, tekst = new.beschrijving WHERE rowid = new.id * 10 + 1;
END;
CREATE TRIGGER action_items_zoek_weg AFTER DELETE ON action_items BEGIN
  DELETE FROM search_index WHERE rowid = old.id * 10 + 1;
END;

CREATE TRIGGER action_item_updates_zoek_nieuw AFTER INSERT ON action_item_updates BEGIN
  INSERT INTO search_index (rowid, type, ref_id, titel, tekst)
    VALUES (new.id * 10 + 2, 'update', new.id, '', new.tekst);
END;
CREATE TRIGGER action_item_updates_zoek_wijzig AFTER UPDATE OF tekst ON action_item_updates BEGIN
  UPDATE search_index SET tekst = new.tekst WHERE rowid = new.id * 10 + 2;
END;
CREATE TRIGGER action_item_updates_zoek_weg AFTER DELETE ON action_item_updates BEGIN
  DELETE FROM search_index WHERE rowid = old.id * 10 + 2;
END;

CREATE TRIGGER meetings_zoek_nieuw AFTER INSERT ON meetings BEGIN
  INSERT INTO search_index (rowid, type, ref_id, titel, tekst)
    VALUES (new.id * 10 + 3, 'vergadering', new.id, '', new.notities);
END;
CREATE TRIGGER meetings_zoek_wijzig AFTER UPDATE OF notities ON meetings BEGIN
  UPDATE search_index SET tekst = new.notities WHERE rowid = new.id * 10 + 3;
END;
CREATE TRIGGER meetings_zoek_weg AFTER DELETE ON meetings BEGIN
  DELETE FROM search_index WHERE rowid = old.id * 10 + 3;
END;
