export type VergaderingRij = {
  id: number
  datum: string
  type: 'bestuur' | 'alv'
  notities: string
  aanwezigen: string | null
  besproken: number
}
export type Besproken = {
  nummer: number
  titel: string
  prio: 1 | 2
  soort: 'tekst' | 'toewijzing' | 'status'
  tekst: string
}

const SELECT = `SELECT v.id, v.datum, v.type, v.notities,
    (SELECT group_concat(COALESCE(u.naam, a.naam_vrij), ', ' ORDER BY a.user_id IS NULL, u.naam)
     FROM meeting_attendees a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.meeting_id = v.id) AS aanwezigen,
    (SELECT COUNT(DISTINCT x.action_item_id) FROM action_item_updates x
     WHERE x.meeting_id = v.id) AS besproken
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
  const [vergadering, besproken, vorige, volgende] = await db.batch([
    db.prepare(`${SELECT} WHERE v.id = ?`).bind(id),
    db
      .prepare(
        `SELECT a.nummer, a.titel, a.prio, x.soort, x.tekst
         FROM action_item_updates x JOIN action_items a ON a.id = x.action_item_id
         WHERE x.meeting_id = ? ORDER BY a.prio, a.nummer, x.id`,
      )
      .bind(id),
    buur('<'),
    buur('>'),
  ])
  type Buur = { id: number; datum: string }
  const gevonden = vergadering?.results[0] as VergaderingRij | undefined
  if (!gevonden) return null
  return {
    vergadering: gevonden,
    besproken: (besproken?.results ?? []) as Besproken[],
    vorige: vorige?.results[0] as Buur | undefined,
    volgende: volgende?.results[0] as Buur | undefined,
  }
}
