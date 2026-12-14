// D1 kan niet exporteren zodra er een FTS5-tabel is, dus we noemen de gewone tabellen
// expliciet. Alleen data: het schema komt uit de migraties en triggers vullen de zoekindex.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { alleenLokaal, query, ROOT, stop, wrangler } from './lib.ts'

alleenLokaal('db:export:local')

const tabellen = query<{ name: string }>(
  `SELECT name FROM pragma_table_list
   WHERE schema = 'main' AND type = 'table' AND name <> 'd1_migrations'
     AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'
   ORDER BY name`,
  '--local',
).map((t) => t.name)
if (!tabellen.length) stop('De lokale database is leeg. Draai eerst npm run db:reset:local.')

mkdirSync(join(ROOT, 'backups'), { recursive: true })
const bestand = `backups/lokaal-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.sql`
wrangler(
  ['d1', 'export', 'DB', '--local', '--no-schema', '--output', bestand, ...tabellen.flatMap((t) => ['--table', t])],
  { stil: true },
)
console.log(`✓ ${tabellen.length} tabellen opgeslagen in ${bestand}`)
