# Ontwerp: VvE Bestuursportaal (fase 1)

Status: goedgekeurd op 2026-12-14 (plan, datamodel en wachtwoordoptie A).

## Doel
De maandelijkse actielijst van een VvE-bestuur (4 leden) van een Word-document naar
een webapp brengen: wie doet wat, wat is er per vergadering besproken, en alles
terug kunnen vinden. Fase 1 van een modulair portaal.

Niet nu: Word-import, bijlagen (R2), MJOP, notificaties. Het ontwerp houdt er wel
rekening mee. Geen betaalde Cloudflare-diensten, geen externe services, geen e-mail.

## Stack
Cloudflare Workers (free plan), Hono 5 met `hono/jsx` (server-side), D1, TypeScript,
gewone formulieren met kleine vanilla snippets. UI in het Nederlands.

## Overwogen aanpakken
- **Wachtwoord-hashing.** A: PBKDF2-SHA256 met 100.000 iteraties en meten na een
  proefdeploy (gekozen). B: ca. 50.000 iteraties plus een geheime sleutel in
  `wrangler secret` (terugvaloptie). Reden: het free plan staat 10 ms CPU per request
  toe; een hash kost op een Mac in Node ca. 11,7 ms. Lokaal is dat niet te toetsen.
- **Zoeken.** FTS5 met `trigram` (gekozen) of `unicode61`. Alleen trigram vindt
  "onderhoud" in "Liftonderhoud". Gevolg: zoektermen van minstens 3 tekens.
- **Tests.** `@cloudflare/vitest-plugin`, de opvolger van `vitest-pool-workers`.

## Datamodel
Technische tijdstippen zijn unix-seconden (INTEGER), vergaderdatums `JJJJ-MM-DD`.

- `users`: email (uniek, hoofdletterongevoelig), naam, password_hash, salt,
  hash_iteraties, rol, actief, created_at
- `sessions`: token_hash, user_id, created_at, last_used_at, expires_at
- `invites`: token_hash, soort (uitnodiging/reset), email, rol, user_id, created_by,
  created_at, expires_at, used_at
- `login_attempts`: email, ip, tijdstip
- `audit_log`: user_id, actie, entiteit, entiteit_id, details (JSON), tijdstip
- `meetings`: datum, type (bestuur/ALV), notities
- `meeting_attendees`: meeting_id, user_id of naam_vrij (CHECK: precies een van beide)
- `action_items`: nummer (uniek), titel, beschrijving, prio (1/2), status
  (open/on_hold/afgerond), created_at en closed_at (datums, vanwege de import)
- `action_item_owners`: action_item_id, user_id of naam_vrij (zelfde CHECK)
- `action_item_updates`: action_item_id, meeting_id NULL, datum, tekst, auteur_id,
  soort (tekst/toewijzing/status)
- `other_topics`: datum, punt, ingebracht_door, meeting_id; `other_topic_updates`
  volgens het patroon van `action_item_updates`
- `decisions`: datum, besluit, meeting_id
- `alv_items`: datum, punt, afgehandeld, meeting_id
- `search_index` (FTS5): type, ref_id, titel, tekst. Datum en vergadering komen via een join,
  zodat ze niet verouderen. Insert-, update- en delete-triggers op elke brontabel.

"Afgehandelde actiepunten" is een weergave op status afgerond, geen tabel.

## Regels
- Alles achter login, behalve `/login`, `/invite/:token` en de statische CSS/JS die de
  loginpagina nodig heeft (bevat geen gegevens).
- Rechten staan in een tabel in `src/core/permissies.ts`; routes noemen alleen het recht.
- Een verzoek doet hooguit een PBKDF2-berekening. Tokens worden met SHA-256 gehasht.
- Sessie: 30 dagen, verlenging hooguit een keer per dag. Deactiveren of een
  wachtwoordreset verwijdert alle sessies van die gebruiker.
- Er blijft altijd minstens een actieve admin over.
- Samenhangende wijzigingen (toewijzing + tijdlijn + audit) gaan in een `batch()`.
  Dat telt ook als een query voor de limiet van 50 per request.
- `ENVIRONMENT` staat standaard op `production`; alleen `.dev.vars` maakt er
  `development` van.
- Nummer van een actiepunt: altijd automatisch, hoogste + 1. Het staat op de achtergrond
  (URL, verwijzingen zoals "zie #16"); alleen de Word-import neemt bestaande nummers over.
- Badge "ligt stil": geen handgeschreven update in de laatste 2 bestuursvergaderingen
  sinds het punt bestaat. Toewijzing en statuswijziging tellen niet.
- Zoekinvoer wordt per term tussen aanhalingstekens gezet voor `MATCH`; de markering
  van treffers wordt pas na het escapen van HTML aangebracht.
- `d1 export` werkt niet met FTS5-tabellen. De export slaat de zoekindex over; bij
  terugzetten vullen de triggers hem opnieuw.
- Elke test begint met een lege, gemigreerde database (de plugin isoleert zelf alleen
  per testbestand).

## Fasering
1. scaffold, D1, auth, gebruikersbeheer, seed, testsetup; daarna proefdeploy
2. actiepunten, updates, toewijzen
3. dashboard en vergaderoverzicht
4. vergaderingmodus
5. zoeken
6. overige lijsten en notulen-export

Elke stap eindigt met groene tests en een lokale controle.
