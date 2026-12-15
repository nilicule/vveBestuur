import type { Status } from '../actiepunten/queries.ts'
import type { Rij } from '../lijsten/eenvoudig.tsx'
import type { VergaderingRij } from './queries.ts'

export type ActieRegel = {
  id: number
  nummer: number
  titel: string
  prio: 1 | 2
  status: Status
  eigenaren: string | null
}
export type ActieUpdate = { action_item_id: number; soort: 'tekst' | 'toewijzing' | 'status'; tekst: string }
export type OverigRegel = { id: number; punt: string; ingebracht_door: string }
export type OverigTekst = { topic_id: number; tekst: string }
export type Afgehandeld = { nummer: number; titel: string; closed_at: string }

export type Notulen = {
  vergadering: VergaderingRij
  acties: ActieRegel[]
  actieUpdates: Map<number, ActieUpdate[]>
  overig: OverigRegel[]
  overigTeksten: Map<number, OverigTekst[]>
  besluiten: Rij[]
  alv: Rij[]
  afgehandeld: Afgehandeld[]
}

const V = '(SELECT datum FROM meetings WHERE id = ?1)'
const LIJST = (tabel: string, kolom: string) =>
  `SELECT t.id, t.datum, t.${kolom} AS tekst, ${tabel === 'alv_items' ? 't.afgehandeld' : 'NULL'} AS afgehandeld,
     t.meeting_id, m.type AS meeting_type
   FROM ${tabel} t LEFT JOIN meetings m ON m.id = t.meeting_id`

/**
 * Alles voor de notulen van een vergadering, in een batch.
 * - Actielijst: wat op die datum liep, plus wat er toen is besproken.
 * - ALV: wat op die datum nog mee moest.
 * - Afgehandeld: afgerond sinds de vorige vergadering van dezelfde soort.
 */
export async function haalNotulen(db: D1Database, vergadering: VergaderingRij): Promise<Notulen> {
  const id = vergadering.id
  const r = await db.batch([
    db
      .prepare(
        // De status van toen: wat later is afgerond, liep toen nog. Voor on hold is er geen geschiedenis.
        `SELECT a.id, a.nummer, a.titel, a.prio,
           CASE WHEN a.closed_at <= ${V} THEN 'afgerond' WHEN a.status = 'afgerond' THEN 'open' ELSE a.status END AS status,
           (SELECT group_concat(COALESCE(u.naam, o.naam_vrij), ', ' ORDER BY o.user_id IS NULL, u.naam)
            FROM action_item_owners o LEFT JOIN users u ON u.id = o.user_id
            WHERE o.action_item_id = a.id) AS eigenaren
         FROM action_items a
         WHERE (a.created_at <= ${V} AND (a.closed_at IS NULL OR a.closed_at >= ${V}))
            OR EXISTS (SELECT 1 FROM action_item_updates x WHERE x.action_item_id = a.id AND x.meeting_id = ?1)
         ORDER BY a.prio, a.nummer`,
      )
      .bind(id),
    db
      .prepare('SELECT action_item_id, soort, tekst FROM action_item_updates WHERE meeting_id = ? ORDER BY id')
      .bind(id),
    db
      .prepare(
        `SELECT t.id, t.punt, t.ingebracht_door FROM other_topics t
         WHERE t.meeting_id = ?1 OR EXISTS (SELECT 1 FROM other_topic_updates x WHERE x.topic_id = t.id AND x.meeting_id = ?1)
         ORDER BY t.id`,
      )
      .bind(id),
    db.prepare('SELECT topic_id, tekst FROM other_topic_updates WHERE meeting_id = ? ORDER BY id').bind(id),
    db.prepare(`${LIJST('decisions', 'besluit')} WHERE t.meeting_id = ? ORDER BY t.id`).bind(id),
    db
      .prepare(
        `${LIJST('alv_items', 'punt')} WHERE t.datum <= ${V} AND (t.afgehandeld IS NULL OR t.afgehandeld >= ${V})
         ORDER BY t.datum, t.id`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT nummer, titel, closed_at FROM action_items
         WHERE closed_at <= ${V} AND closed_at > COALESCE(
           (SELECT MAX(p.datum) FROM meetings p WHERE p.type = (SELECT type FROM meetings WHERE id = ?1)
              AND p.datum < ${V}), '')
         ORDER BY closed_at, nummer`,
      )
      .bind(id),
  ])
  const rijen = <T>(i: number) => r[i]!.results as T[]
  return {
    vergadering,
    acties: rijen<ActieRegel>(0),
    actieUpdates: Map.groupBy(rijen<ActieUpdate>(1), (u) => u.action_item_id),
    overig: rijen<OverigRegel>(2),
    overigTeksten: Map.groupBy(rijen<OverigTekst>(3), (u) => u.topic_id),
    besluiten: rijen<Rij>(4),
    alv: rijen<Rij>(5),
    afgehandeld: rijen<Afgehandeld>(6),
  }
}

