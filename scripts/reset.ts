// Leegt de database met SQL in plaats van het bestand te verwijderen: een draaiende
// `npm run dev` houdt dat bestand open en zou anders alleen nog fouten geven.
import { alleenLokaal, query, voerUit, wrangler } from './lib.ts'

alleenLokaal('db:reset:local')

// Triggers eerst: die gaan anders nog af terwijl de zoekindex al weg is.
const triggers = query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'trigger'", '--local')
// Dan de virtuele tabellen; hun schaduwtabellen verdwijnen vanzelf mee.
const tabellen = query<{ name: string }>(
  `SELECT name FROM pragma_table_list
   WHERE schema = 'main' AND type IN ('table', 'virtual')
     AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'
   ORDER BY type = 'virtual' DESC`,
  '--local',
)
if (tabellen.length)
  voerUit(
    [
      'PRAGMA defer_foreign_keys = ON;',
      ...triggers.map((t) => `DROP TRIGGER "${t.name}";`),
      ...tabellen.map((t) => `DROP TABLE IF EXISTS "${t.name}";`),
    ].join('\n'),
    '--local',
  )
wrangler(['d1', 'migrations', 'apply', 'DB', '--local'])
await import('./seed.ts')
