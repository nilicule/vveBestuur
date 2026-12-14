// Testdata voor de lokale database. Alle namen en adressen zijn verzonnen.
import type { Rol } from '../src/core/permissies.ts'
import { hashToken, nieuwToken } from '../src/core/tokens.ts'
import { hashWachtwoord } from '../src/core/wachtwoord.ts'
import { alleenLokaal, query, sql, stop, voerUit } from './lib.ts'

alleenLokaal('db:seed:local')

const GEBRUIKERS: { email: string; naam: string; rol: Rol; wachtwoord: string }[] = [
  { email: 'admin@test.local', naam: 'Anna de Beheer', rol: 'admin', wachtwoord: 'admin-test-1234' },
  { email: 'bestuur1@test.local', naam: 'Bram Voorbeeld', rol: 'bestuur', wachtwoord: 'bestuur1-test-1234' },
  { email: 'bestuur2@test.local', naam: 'Carla Proef', rol: 'bestuur', wachtwoord: 'bestuur2-test-1234' },
  { email: 'lezer@test.local', naam: 'Dirk Lezer', rol: 'lezer', wachtwoord: 'lezer-test-1234' },
]

const [telling] = query<{ n: number }>('SELECT COUNT(*) AS n FROM users', '--local')
if (telling!.n > 0)
  stop('De lokale database bevat al gebruikers. Gebruik npm run db:reset:local om opnieuw te beginnen.')

const regels: string[] = []
for (const g of GEBRUIKERS) {
  const { hash, salt, iteraties } = await hashWachtwoord(g.wachtwoord)
  regels.push(
    `INSERT INTO users (email, naam, rol, password_hash, salt, hash_iteraties)
     VALUES (${[g.email, g.naam, g.rol, hash, salt, iteraties].map(sql).join(', ')});`,
  )
}

const token = nieuwToken()
regels.push(
  `INSERT INTO invites (token_hash, soort, email, rol, created_by, expires_at)
   VALUES (${sql(await hashToken(token))}, 'uitnodiging', 'nieuw@test.local', 'lezer',
     (SELECT id FROM users WHERE email = 'admin@test.local'), unixepoch() + 7 * 86400);`,
)
voerUit(regels.join('\n'), '--local')

console.log('\n✓ Testdata geladen. Inloggen kan met:\n')
for (const g of GEBRUIKERS) console.log(`  ${g.email.padEnd(22)} ${g.wachtwoord}`)
console.log(`\n  Openstaande uitnodiging: http://localhost:8787/invite/${token}\n`)
