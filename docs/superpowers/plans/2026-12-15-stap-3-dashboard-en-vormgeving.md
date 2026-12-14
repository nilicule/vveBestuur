# Stap 3: dashboard, vergaderoverzicht en nieuwe vormgeving

**Ontwerp:** `docs/superpowers/specs/2026-12-14-vve-bestuursportaal-design.md`

## Vormgeving
- Motief "de gevel": per actiepunt zes ramen, een per bestuursvergadering. Verlicht = een
  handgeschreven update in de periode vanaf die vergadering tot de volgende; donker = stil;
  alleen een omtrek = het punt bestond nog niet. Het aantal donkere ramen achteraan is precies
  hoe lang het punt stilligt.
- Kleuren via `light-dark()`. Thema systeem/licht/donker staat in de cookie `thema` en wordt
  op de server in `<html data-thema>` gezet, zodat er geen flits is bij het laden.
- Familjen Grotesk (koppen) en Atkinson Hyperlegible Next (tekst), zelf gehost, OFL.
- Geen inline styles: de CSP staat die niet toe.

## Gedrag
- Mijn taken: alles wat niet afgerond is, op prio en dan op langst zonder update.
- "Ligt stil": 2 of meer bestuursvergaderingen na de laatste handgeschreven update (of na het
  ontstaan). Niet bij on hold, want dat is een bewuste keuze.
- Snelle acties zitten per taak in een uitklapper en keren terug naar het dashboard.
- Vergaderingen: lijst en detailpagina. Aanmaken volgt in stap 4, besluiten en overige
  punten in stap 6, zoeken in stap 5.

## Taken
- [x] 1. Layout, thema en stijl
- [x] 2. Ritme (ramen) en "ligt stil"
- [x] 3. Dashboard met snelle acties
- [x] 4. Vergaderoverzicht en detailpagina, aanklikbare datums in de tijdlijn
- [x] 5. Permissiematrix, tests, controle in de browser in licht, donker en mobiel
