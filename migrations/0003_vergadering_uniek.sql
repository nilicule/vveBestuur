-- Vangt dubbel klikken op "Vergadering starten" af, ook als beide verzoeken tegelijk binnenkomen.
DROP INDEX meetings_datum;
CREATE UNIQUE INDEX meetings_datum_type ON meetings (datum, type);
