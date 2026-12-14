# Stap 5: zoeken

**Ontwerp:** `docs/superpowers/specs/2026-12-14-vve-bestuursportaal-design.md`

## Keuzes
- Geindexeerd: titel en beschrijving van actiepunten, alle updates, notities van vergaderingen.
  Triggers houden `search_index` bij; stap 6 voegt besluiten, ALV-punten en overige punten toe.
- Alle woorden moeten voorkomen, maar mogen verspreid staan over titel, beschrijving en updates
  van een actiepunt. "Tussen aanhalingstekens" zoekt een exacte woordgroep.
- Woorden korter dan 3 tekens worden overgeslagen, met een melding.
- Periode en soort vergadering gelden voor de update waarin de tekst staat. Staat de tekst in
  titel of beschrijving, dan telt of er in die periode of vergaderingen iets met het punt gebeurde.
- Eigenaar, status en prio gelden alleen voor actiepunten; dan vervallen de vergaderingen.
- De database markeert treffers met stuurtekens; pas JSX maakt daar `<mark>` van, na escapen.

## Taken
- [x] 1. Index, triggers en vullen van bestaande gegevens
- [x] 2. Zoekpagina met filters, zoekveld op het dashboard
- [x] 3. Link naar de juiste update in de tijdlijn
- [x] 4. Tests, back-up en reset met zoekindex, controle in de browser
