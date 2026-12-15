import { auditRegel } from '../../core/audit.ts'
import type { Eigenaar, Keuze } from '../actiepunten/queries.ts'

export type VergaderingRij = {
  id: number
  datum: string
  type: 'bestuur' | 'alv'
  notities: string
  aanwezigen: string | null
  besproken: number
  besluiten: number
}

const SELECT = `SELECT v.id, v.datum, v.type, v.notities,
    (SELECT group_concat(COALESCE(u.naam, a.naam_vrij), ', ' ORDER BY a.user_id IS NULL, u.naam)
     FROM meeting_attendees a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.meeting_id = v.id) AS aanwezigen,
    (SELECT COUNT(DISTINCT x.action_item_id) FROM action_item_updates x
     WHERE x.meeting_id = v.id) AS besproken,
    (SELECT COUNT(*) FROM decisions d WHERE d.meeting_id = v.id) AS besluiten
  FROM meetings v`

/** Nieuwste eerst. Een limiet van -1 betekent in SQLite: alles. */
export const alleVergaderingen = async (db: D1Database, limiet = -1) =>
  (
    await db
      .prepare(`${SELECT} ORDER BY v.datum DESC, v.id DESC LIMIT ?`)
      .bind(limiet)
      .all<VergaderingRij>()
  ).results

export async function vergaderingDetail(db: D1Database, id: number) {
  const buur = (richting: '<' | '>') =>
    db
      .prepare(
        `SELECT id, datum FROM meetings
         WHERE (datum, id) ${richting} (SELECT datum, id FROM meetings WHERE id = ?)
         ORDER BY datum ${richting === '<' ? 'DESC' : 'ASC'}, id ${richting === '<' ? 'DESC' : 'ASC'} LIMIT 1`,
      )
      .bind(id)
  const [vergadering, vorige, volgende] = await db.batch([
    db.prepare(`${SELECT} WHERE v.id = ?`).bind(id),
    buur('<'),
    buur('>'),
  ])
  type Buur = { id: number; datum: string }
  const gevonden = vergadering?.results[0] as VergaderingRij | undefined
  if (!gevonden) return null
  return {
    vergadering: gevonden,
    vorige: vorige?.results[0] as Buur | undefined,
    volgende: volgende?.results[0] as Buur | undefined,
  }
}

// --- Aanmaken en bewerken ---------------------------------------------------

export type VergaderingVelden = { datum: string; type: 'bestuur' | 'alv'; notities: string }

const NIEUWSTE = '(SELECT MAX(id) FROM meetings)'

const aanwezigenInvoegen = (db: D1Database, keuze: Keuze, id: number | null) => {
  const doel = id === null ? NIEUWSTE : '?'
  const vast = id === null ? [] : [id]
  return [
    ...keuze.gebruikers.map((g) =>
      db.prepare(`INSERT INTO meeting_attendees (meeting_id, user_id) VALUES (${doel}, ?)`).bind(...vast, g.id),
    ),
    ...keuze.vrij.map((naam) =>
      db.prepare(`INSERT INTO meeting_attendees (meeting_id, naam_vrij) VALUES (${doel}, ?)`).bind(...vast, naam),
    ),
  ]
}

export const aanwezigen = async (db: D1Database, id: number) =>
  (
    await db
      .prepare(
        `SELECT a.user_id, COALESCE(u.naam, a.naam_vrij) AS naam, COALESCE(u.actief, 1) AS actief
         FROM meeting_attendees a LEFT JOIN users u ON u.id = a.user_id
         WHERE a.meeting_id = ? ORDER BY a.id`,
      )
      .bind(id)
      .all<Eigenaar>()
  ).results

/** Bestaat er al een vergadering van dit type op deze datum? Vangt ook dubbel klikken af. */
export const zelfdeDag = (db: D1Database, v: VergaderingVelden, behalve = 0) =>
  db
    .prepare('SELECT id FROM meetings WHERE datum = ? AND type = ? AND id <> ?')
    .bind(v.datum, v.type, behalve)
    .first<{ id: number }>()

export async function maakVergadering(
  db: D1Database,
  auteurId: number,
  v: VergaderingVelden,
  keuze: Keuze,
) {
  const [nieuw] = await db.batch([
    db
      .prepare('INSERT INTO meetings (datum, type, notities) VALUES (?, ?, ?) RETURNING id')
      .bind(v.datum, v.type, v.notities),
    ...aanwezigenInvoegen(db, keuze, null),
    db
      .prepare(
        `INSERT INTO audit_log (user_id, actie, entiteit, entiteit_id, details)
         VALUES (?, 'aangemaakt', 'vergadering', ${NIEUWSTE}, ?)`,
      )
      .bind(auteurId, JSON.stringify({ datum: v.datum, type: v.type })),
  ])
  return (nieuw!.results[0] as { id: number }).id
}

export const bewerkVergadering = (
  db: D1Database,
  auteurId: number,
  oud: VergaderingRij,
  v: VergaderingVelden,
  keuze: Keuze,
) =>
  db.batch([
    // Punten die in deze vergadering zijn afgesloten, schuiven mee met de datum.
    db
      .prepare(
        `UPDATE action_items SET closed_at = ?1 WHERE closed_at = ?2 AND id IN
           (SELECT action_item_id FROM action_item_updates WHERE meeting_id = ?3 AND soort = 'status')`,
      )
      .bind(v.datum, oud.datum, oud.id),
    // Net als punten die er zijn ontstaan; anders lijken ze al voor de vergadering stil te liggen.
    db
      .prepare(
        `UPDATE action_items SET created_at = ?1 WHERE created_at = ?2 AND id IN
           (SELECT action_item_id FROM action_item_updates WHERE meeting_id = ?3)`,
      )
      .bind(v.datum, oud.datum, oud.id),
    ...['action_item_updates', 'decisions', 'alv_items', 'other_topics', 'other_topic_updates'].map((tabel) =>
      db.prepare(`UPDATE ${tabel} SET datum = ? WHERE meeting_id = ?`).bind(v.datum, oud.id),
    ),
    db
      .prepare('UPDATE meetings SET datum = ?, type = ?, notities = ? WHERE id = ?')
      .bind(v.datum, v.type, v.notities, oud.id),
    db.prepare('DELETE FROM meeting_attendees WHERE meeting_id = ?').bind(oud.id),
    ...aanwezigenInvoegen(db, keuze, oud.id),
    auditRegel(db, {
      userId: auteurId,
      actie: 'bewerkt',
      entiteit: 'vergadering',
      entiteitId: oud.id,
      details: { van: { datum: oud.datum, type: oud.type }, naar: { datum: v.datum, type: v.type } },
    }),
  ])

/** False als er al iets aan de vergadering hangt. */
const GEKOPPELD = ['action_item_updates', 'decisions', 'alv_items', 'other_topics', 'other_topic_updates']
const leeg = (id: number) => ({
  sql: GEKOPPELD.map((t) => `NOT EXISTS (SELECT 1 FROM ${t} WHERE meeting_id = ?)`).join(' AND '),
  waarden: GEKOPPELD.map(() => id),
})

/** Hangt er nog niets aan de vergadering? Alleen dan kan ze weg. */
export const isLeeg = async (db: D1Database, id: number) => {
  const { sql, waarden } = leeg(id)
  return (await db.prepare(`SELECT ${sql} AS leeg`).bind(...waarden).first<{ leeg: number }>())!.leeg === 1
}

export async function verwijderVergadering(db: D1Database, auteurId: number, v: VergaderingRij) {
  const mits = leeg(v.id)
  const [, weg] = await db.batch([
    auditRegel(
      db,
      {
        userId: auteurId,
        actie: 'verwijderd',
        entiteit: 'vergadering',
        entiteitId: v.id,
        details: { datum: v.datum, type: v.type },
      },
      mits,
    ),
    db.prepare(`DELETE FROM meetings WHERE id = ? AND ${mits.sql}`).bind(v.id, ...mits.waarden),
  ])
  return weg!.meta.changes > 0
}

export const zoekVergadering = (db: D1Database, id: number) =>
  db.prepare(`${SELECT} WHERE v.id = ?`).bind(id).first<VergaderingRij>()

// --- Vergaderingmodus -------------------------------------------------------

export type Stop = { nummer: number; titel: string; prio: 1 | 2; besproken: number }

/** De punten om langs te lopen: alles wat loopt, plus wat in deze vergadering is bijgewerkt. */
export const route = async (db: D1Database, id: number) =>
  (
    await db
      .prepare(
        `SELECT * FROM (
           SELECT a.nummer, a.titel, a.prio, a.status,
             EXISTS (SELECT 1 FROM action_item_updates x
                     WHERE x.action_item_id = a.id AND x.meeting_id = ?) AS besproken
           FROM action_items a)
         WHERE status <> 'afgerond' OR besproken
         ORDER BY prio, nummer`,
      )
      .bind(id)
      .all<Stop>()
  ).results

/** Het eerste onbesproken punt na `nummer`, of vanaf het begin als er geen nummer is. */
export function volgendeStop(stops: Stop[], nummer?: number): Stop | undefined {
  const vanaf = nummer === undefined ? 0 : stops.findIndex((s) => s.nummer === nummer) + 1
  return stops.slice(vanaf).find((s) => !s.besproken)
}
