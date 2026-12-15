# VvE Bestuursportaal

Actiepunten, vergaderingen en besluiten van het VvE-bestuur. Draait op Cloudflare
Workers en D1, binnen het free plan. Ontwerp en fasering staan in
[`docs/superpowers/specs`](docs/superpowers/specs/2026-12-14-vve-bestuursportaal-design.md).

Nu gebouwd: inloggen en gebruikersbeheer (stap 1), actiepunten met updates en toewijzen
(stap 2), het dashboard met vergaderoverzicht (stap 3), de vergaderingmodus (stap 4),
zoeken (stap 5) en de overige lijsten met notulen (stap 6).

## Lokaal starten

Nodig: Node 22.18 of nieuwer. Een Cloudflare-account is niet nodig.

```sh
git clone <repo> && cd <map>
npm install
cp .dev.vars.example .dev.vars
npm run db:reset:local
npm run dev
```

Open http://localhost:8787 en log in met `admin@test.local` / `admin-test-1234`.
`npm run dev` toont bij het starten alle testaccounts; `db:reset:local` geeft ook een
uitnodigingslink om te proberen.

## Commando's

| Commando | Wat het doet |
|---|---|
| `npm run dev` | Lokale server met lokale D1 (`.wrangler/state`) |
| `npm test` / `npm run test:watch` | Tests tegen een lokale Workers-runtime |
| `npm run typecheck` | TypeScript controleren |
| `npm run types` | Types opnieuw genereren na een wijziging in `wrangler.jsonc` |
| `npm run db:migrate:local` | Nieuwe migraties toepassen, met behoud van data |
| `npm run db:seed:local` | Testdata in een lege database laden |
| `npm run db:reset:local` | **Wist** de lokale database, migreert en laadt testdata |
| `npm run db:export:local` | Data opslaan in `backups/` |
| `npm run create-admin -- --local` | Beheerder toevoegen (of `--remote`) |

Seed en reset weigeren `--remote`.

Een back-up bevat alleen data. Terugzetten: verwijder `.wrangler/state/v3/d1`, draai
`npm run db:migrate:local` en daarna
`npx wrangler d1 execute DB --local --file backups/<bestand>.sql`.

Een volledige `wrangler d1 export` werkt niet door de zoekindex, ook niet met `--remote`.
Geef daar net als `db:export:local` de tabellen mee met `--table` en gebruik `--no-schema`.

## Naar Cloudflare

Eenmalig:

```sh
npx wrangler login
npx wrangler d1 create vve-bestuursportaal   # zet het database_id in wrangler.jsonc
npm run db:migrate:remote
npm run deploy
npm run create-admin -- --remote
```

Daarna bij elke nieuwe versie: `npm test`, `npm run db:migrate:remote`, `npm run deploy`.

`ENVIRONMENT` staat in `wrangler.jsonc` op `production`; zet `.dev.vars` nooit online.
Er zijn op dit moment geen secrets nodig. Komt er een bij: `npx wrangler secret put NAAM`.

## Limieten van het free plan

- **10 ms CPU per request.** Een wachtwoord-hash (PBKDF2, 100.000 iteraties) zit daar dicht
  tegenaan. Lokaal geldt de limiet niet; controleer na de eerste deploy of inloggen
  betrouwbaar werkt. Fout 1102 betekent dat de limiet is overschreden.
- **50 D1-queries per request.** Een `batch()` telt als een query.

## Structuur

- `src/core`: login, sessies, rechten, CSRF, audit, layout
- `src/modules`: een map per onderdeel, geregistreerd in `src/modules/index.ts`
- `src/core/permissies.ts`: de enige plek waar staat welke rol wat mag
- `public`: stijl, thema en zelf gehoste lettertypen (SIL Open Font License)
- `migrations`, `scripts`, `test`

Voeg je een route toe, zet die dan ook in de matrix in `test/permissies.test.ts`;
anders faalt de test.
