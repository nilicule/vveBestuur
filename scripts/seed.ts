// Testdata voor de lokale database. Alle namen en adressen zijn verzonnen.
import { hashToken, nieuwToken } from '../src/core/tokens.ts'
import { hashWachtwoord } from '../src/core/wachtwoord.ts'
import { vandaag } from '../src/core/datum.ts'
import { alleenLokaal, query, sql, stop, voerUit } from './lib.ts'
import { ALV_PUNTEN, BESLUITEN, GEBRUIKERS, OVERIG, PUNTEN, toonAccounts, VERGADERINGEN } from './seed-data.ts'

alleenLokaal('db:seed:local')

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

const userId = (naam: string) => {
  const g = GEBRUIKERS.find((x) => x.email === `${naam}@test.local`)
  return g && `(SELECT id FROM users WHERE email = ${sql(g.email)})`
}
const naamVan = (wie: string) => GEBRUIKERS.find((g) => g.email === `${wie}@test.local`)?.naam ?? wie
// Een account of een vrije naam, als kolommen (user_id, naam_vrij).
const persoon = (wie: string) => (userId(wie) ? `${userId(wie)}, NULL` : `NULL, ${sql(wie)}`)

const nu = new Date()
const datums = new Map<number, string>()
for (const v of VERGADERINGEN) {
  const datum = vandaag(new Date(Date.UTC(nu.getUTCFullYear(), nu.getUTCMonth() - v.maandenTerug, 10, 12)))
  datums.set(v.id, datum)
  regels.push(`INSERT INTO meetings (id, datum, type) VALUES (${v.id}, ${sql(datum)}, ${sql(v.type)});`)
  for (const wie of v.aanwezig)
    regels.push(
      `INSERT INTO meeting_attendees (meeting_id, user_id, naam_vrij) VALUES (${v.id}, ${persoon(wie)});`,
    )
}

for (const p of PUNTEN) {
  const afgesloten = p.klaar ? datums.get(p.klaar)! : null
  regels.push(
    `INSERT INTO action_items (nummer, titel, beschrijving, prio, status, created_at, closed_at)
     VALUES (${[p.nummer, p.titel, p.beschrijving ?? '', p.prio, p.status ?? 'open', datums.get(p.sinds)!, afgesloten].map(sql).join(', ')});`,
  )
  const punt = `(SELECT id FROM action_items WHERE nummer = ${p.nummer})`
  const update = (vergadering: number, soort: string, tekst: string) =>
    regels.push(
      `INSERT INTO action_item_updates (action_item_id, meeting_id, datum, soort, tekst, auteur_id)
       VALUES (${punt}, ${vergadering}, ${[datums.get(vergadering)!, soort, tekst].map(sql).join(', ')}, ${userId('admin')});`,
    )
  for (const wie of p.wie)
    regels.push(
      `INSERT INTO action_item_owners (action_item_id, user_id, naam_vrij) VALUES (${punt}, ${persoon(wie)});`,
    )
  if (p.wie.length) update(p.sinds, 'toewijzing', `Toegewezen aan ${p.wie.map(naamVan).join(', ')}.`)
  for (const [vergadering, tekst] of p.updates) update(vergadering, 'tekst', tekst)
  if (p.klaar) update(p.klaar, 'status', 'Status gewijzigd van Open naar Afgerond.')
}
const admin = userId('admin')
for (const [v, tekst] of BESLUITEN)
  regels.push(
    `INSERT INTO decisions (datum, besluit, meeting_id, auteur_id) VALUES (${sql(datums.get(v)!)}, ${sql(tekst)}, ${v}, ${admin});`,
  )
for (const [v, tekst, klaar] of ALV_PUNTEN)
  regels.push(
    `INSERT INTO alv_items (datum, punt, afgehandeld, meeting_id, auteur_id)
     VALUES (${[datums.get(v)!, tekst, klaar ? datums.get(klaar)! : null].map(sql).join(', ')}, ${v}, ${admin});`,
  )
for (const o of OVERIG) {
  regels.push(
    `INSERT INTO other_topics (datum, punt, ingebracht_door, meeting_id, auteur_id)
     VALUES (${[datums.get(o.vergadering)!, o.punt, o.door ?? ''].map(sql).join(', ')}, ${o.vergadering}, ${admin});`,
  )
  for (const [v, tekst] of o.updates)
    regels.push(
      `INSERT INTO other_topic_updates (topic_id, meeting_id, datum, tekst, auteur_id)
       VALUES ((SELECT MAX(id) FROM other_topics), ${v}, ${sql(datums.get(v)!)}, ${sql(tekst)}, ${admin});`,
    )
}
voerUit(regels.join('\n'), '--local')

console.log('\n✓ Testdata geladen. Inloggen kan met:\n')
toonAccounts()
console.log(`\n  Openstaande uitnodiging: http://localhost:8787/invite/${token}\n`)
