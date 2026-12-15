# Stap 6: overige lijsten en notulen

**Ontwerp:** `docs/superpowers/specs/2026-12-14-vve-bestuursportaal-design.md`

## Keuzes
- Besluiten en ALV-punten: een tekst met datum, eventueel bij een vergadering. Ze delen een basis
  (`src/modules/lijsten/eenvoudig.tsx`). ALV-punten krijgen een datum van afhandelen.
- Overige punten: onderwerp, "ingebracht door" en een tijdlijn met updates, zonder eigenaar of status.
- Hoort iets bij een vergadering, dan is de datum die van de vergadering. Een nieuwe vergaderdatum
  schuift mee. Zonder vergadering: de datum van vandaag, en bij bewerken blijft de datum gelijk.
- De vergaderpagina zijn de notulen, in de volgorde van het Word-document:
  - Actielijst: wat op die datum liep, met de updates uit die vergadering.
  - Overige besproken punten.
  - Besluiten: genomen in die vergadering.
  - Meenemen naar de volgende ALV: wat op die datum nog openstond.
  - Afgehandelde actiepunten: afgerond sinds de vorige vergadering van dezelfde soort.
- Eigenaren in de actielijst zijn de huidige; een geschiedenis van eigenaren is er niet.
- Afdrukken via een pagina zonder zijbalk; Markdown als download.
- Zoeken: alle nieuwe teksten in `search_index`. Filters op eigenaar, status of prio laten de
  lijsten weg, net als vergaderingen.
- Afgehandelde acties: het filter Afgerond bij Actiepunten, nieuwste eerst.

## Taken
- [x] 1. Migratie met tabellen en zoektriggers
- [x] 2. Besluiten, ALV-punten, overige punten
- [x] 3. Notulen op de vergaderpagina, afdrukversie, Markdown
- [x] 4. Zoeken uitbreiden, verwijderbewaking en datumverschuiving voor vergaderingen
- [x] 5. Seed, tests, controle in de browser
