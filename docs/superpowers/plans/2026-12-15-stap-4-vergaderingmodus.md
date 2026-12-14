# Stap 4: vergaderingmodus

**Ontwerp:** `docs/superpowers/specs/2026-12-14-vve-bestuursportaal-design.md`

## Keuzes
- `/vergaderingen/:id/doorlopen` toont een actiepunt tegelijk. De lijst bestaat uit alle punten
  die niet afgerond zijn, plus wat in deze vergadering is bijgewerkt. Volgorde: prio, nummer.
- "Besproken" = er hangt een update (elke soort) aan deze vergadering. Er is geen aparte
  voortgang om op te slaan, dus verdergaan kan altijd en op elk apparaat.
- Een formulier per punt; update, status en eigenaren gaan in een batch(). Leeg opslaan = overslaan.
- Na opslaan of overslaan: het volgende onbesproken punt. Is dat er niet, dan de vergaderpagina.
- Het formulier stuurt de oorspronkelijke status en eigenaren mee. Alleen wat de gebruiker zelf
  veranderde wordt toegepast, zodat twee bestuursleden elkaars wijziging niet terugdraaien.
- Een vergadering telt pas vanaf de dag erna als "stil".
- Geen twee vergaderingen van hetzelfde type op een datum (vangt dubbel klikken af).
- Verwijderen kan alleen zolang er niets aan de vergadering hangt.

## Taken
- [x] 1. Vergadering aanmaken, bewerken, verwijderen
- [x] 2. Doorlopen
- [x] 3. Nieuw actiepunt vanuit de vergadering
- [x] 4. Ritme: vergadering van vandaag
- [x] 5. Permissiematrix, tests, controle in de browser
