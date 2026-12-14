# Stap 2: actiepunten, updates en toewijzen

**Doel:** actiepunten beheren met een tijdlijn, eigenaren en klikbare verwijzingen.
**Ontwerp:** `docs/superpowers/specs/2026-12-14-vve-bestuursportaal-design.md`

## Keuzes
- URL's gebruiken het nummer (`/actiepunten/16`), zodat "zie #16" direct linkt.
- `created_at` en `closed_at` van een actiepunt zijn datums (JJJJ-MM-DD), zodat de
  Word-import historische datums kan overnemen.
- Een update die aan een vergadering hangt, toont altijd de datum van die vergadering.
- Verwijzingen linken alleen naar nummers die bestaan.
- Toewijzen zonder wijziging maakt geen tijdlijnregel; een toelichting wordt dan een
  gewone update, zodat er geen tekst verloren gaat.
- Een gedeactiveerde eigenaar blijft staan tot iemand hem weghaalt, maar is niet nieuw te kiezen.

## Taken
- [x] 1. Migratie: meetings, meeting_attendees, action_items, action_item_owners, action_item_updates
- [x] 2. Aanmaken en bewerken, met automatisch nummer
- [x] 3. Updates toevoegen en bewerken, status wijzigen
- [x] 4. Toewijzen: eigenaren, tijdlijnregel en audit in een batch
- [x] 5. Verwijzingen als links
- [x] 6. Overzicht met filters op persoon, status en prio
- [x] 7. Permissiematrix, seed, README, controle in de browser
