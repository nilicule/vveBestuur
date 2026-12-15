import type { Status } from '../actiepunten/queries.ts'

// --- Zoekterm ---------------------------------------------------------------

const MIN_TEKENS = 3
const MAX_WOORDEN = 6

/** Splitst de invoer in woorden en "exacte groepen"; te korte woorden apart. */
export function leesTermen(invoer: string) {
  const schoon = invoer.slice(0, 200).replace(/\p{Cc}/gu, ' ')
  const delen = [...schoon.matchAll(/"([^"]+)"|([^\s"]+)/g)]
    .map((m) => m[1]?.trim() ?? m[2]!.replace(/^[.,;:!?()]+|[.,;:!?()]+$/g, ''))
    .filter(Boolean)
  const uniek = [...new Set(delen)]
  const lang = (t: string) => [...t].length >= MIN_TEKENS
  return { termen: uniek.filter(lang).slice(0, MAX_WOORDEN), teKort: uniek.filter((t) => !lang(t)) }
}

/** Elke term gaat letterlijk tussen aanhalingstekens, zodat FTS5-syntax geen betekenis heeft. */
const letterlijk = (term: string) => `"${term.replaceAll('"', '""')}"`

// --- Zoeken -----------------------------------------------------------------

export type ZoekFilter = {
  van: string
  tot: string
  eigenaar: string
  status: Status | ''
  prio: 1 | 2 | null
  type: 'bestuur' | 'alv' | ''
}

export type Treffer = {
  soort: 'actiepunt' | 'update'
  ref_id: number
  nummer: number
  titel: string
  prio: 1 | 2
  status: Status
  datum: string
  /** Met markeertekens rond de treffers. */
  gemarkeerde_titel: string
  tekst: string
}
export type OverigTreffer = {
  soort: 'overig' | 'overig_update'
  ref_id: number
  topic_id: number
  punt: string
  datum: string
  gemarkeerde_titel: string
  tekst: string
}
export type LijstTreffer = {
  soort: 'besluit' | 'alv'
  ref_id: number
  datum: string
  meeting_id: number | null
  afgehandeld: string | null
  tekst: string
}
export type VergaderingTreffer = { id: number; datum: string; type: 'bestuur' | 'alv'; tekst: string }

export const BEGIN = '\u0002'
export const EINDE = '\u0003'
const markeer = (kolom: 2 | 3) => `highlight(search_index, ${kolom}, char(2), char(3))`

export const MAX_TREFFERS = 200

export async function zoekTekst(db: D1Database, termen: string[], f: ZoekFilter) {
  const een = termen.map(letterlijk)
  const elk = een.join(' OR ')

  // Voorwaarden op een datum en op de soort van de vergadering, voor een update `x` in `m`.
  const moment = (datum: string, type: string) => {
    const delen: [string, string][] = []
    if (f.van) delen.push([`${datum} >= ?`, f.van])
    if (f.tot) delen.push([`${datum} <= ?`, f.tot])
    if (f.type) delen.push([`${type} = ?`, f.type])
    return { sql: delen.map((d) => d[0]).join(' AND ') || '1', waarden: delen.map((d) => d[1]) }
  }
  const bijUpdate = moment('COALESCE(m.datum, x.datum)', 'm.type')
  const bijAnder = moment('COALESCE(ym.datum, y.datum)', 'ym.type')
  const bijPunt = moment('a.created_at', "''")

  const punt: string[] = []
  const puntWaarden: unknown[] = []
  const eis = (sql: string, ...w: unknown[]) => {
    punt.push(`AND ${sql}`)
    puntWaarden.push(...w)
  }
  if (f.status) eis('a.status = ?', f.status)
  if (f.prio) eis('a.prio = ?', f.prio)
  if (f.eigenaar === 'geen')
    eis('NOT EXISTS (SELECT 1 FROM action_item_owners o WHERE o.action_item_id = a.id)')
  else if (f.eigenaar) {
    const vrij = f.eigenaar.startsWith('naam:')
    eis(
      `EXISTS (SELECT 1 FROM action_item_owners o
               WHERE o.action_item_id = a.id AND o.${vrij ? 'naam_vrij' : 'user_id'} = ?)`,
      vrij ? f.eigenaar.slice(5) : Number(f.eigenaar),
    )
  }

  // Per term de actiepunten waar die ergens voorkomt; de doorsnede heeft alle termen.
  const metAlleTermen = een
    .map(
      () => `SELECT CASE s.type WHEN 'update' THEN x.action_item_id ELSE s.ref_id END
             FROM search_index s LEFT JOIN action_item_updates x ON s.type = 'update' AND x.id = s.ref_id
             WHERE s.search_index MATCH ? AND s.type IN ('actiepunt', 'update')`,
    )
    .join(' INTERSECT ')

  const punten = db
    .prepare(
      `SELECT s.type AS soort, s.ref_id, a.nummer, a.titel, a.prio, a.status,
         COALESCE(m.datum, x.datum, a.created_at) AS datum,
         ${markeer(2)} AS gemarkeerde_titel, ${markeer(3)} AS tekst
       FROM search_index s
       LEFT JOIN action_item_updates x ON s.type = 'update' AND x.id = s.ref_id
       LEFT JOIN meetings m ON m.id = x.meeting_id
       JOIN action_items a ON a.id = CASE s.type WHEN 'update' THEN x.action_item_id ELSE s.ref_id END
       WHERE s.search_index MATCH ? AND s.type IN ('actiepunt', 'update')
         AND a.id IN (${metAlleTermen})
         AND CASE s.type WHEN 'update' THEN ${bijUpdate.sql}
             ELSE (${bijPunt.sql}) OR EXISTS (
               SELECT 1 FROM action_item_updates y LEFT JOIN meetings ym ON ym.id = y.meeting_id
               WHERE y.action_item_id = a.id AND ${bijAnder.sql}) END
         ${punt.join(' ')}
       ORDER BY s.type = 'update', datum DESC, s.ref_id DESC
       LIMIT ${MAX_TREFFERS + 1}`,
    )
    .bind(elk, ...een, ...bijUpdate.waarden, ...bijPunt.waarden, ...bijAnder.waarden, ...puntWaarden)

  const bijVergadering = moment('m.datum', 'm.type')
  const vergaderingen = db
    .prepare(
      `SELECT m.id, m.datum, m.type, ${markeer(3)} AS tekst
       FROM search_index s JOIN meetings m ON m.id = s.ref_id
       WHERE s.search_index MATCH ? AND s.type = 'vergadering'
         AND ${bijVergadering.sql} AND ${punt.length ? '0' : '1'}
       ORDER BY m.datum DESC LIMIT 50`,
    )
    .bind(een.join(' AND '), ...bijVergadering.waarden)

  // Overige punten: net als actiepunten, met de datum van het punt zelf als ontstaansdatum.
  const bijOverigUpdate = moment('COALESCE(m.datum, x.datum)', 'm.type')
  const bijOnderwerp = moment('t.datum', 'tm.type')
  const bijAndereOverig = moment('COALESCE(ym.datum, y.datum)', 'ym.type')
  const overigMetAlles = een
    .map(
      () => `SELECT CASE s.type WHEN 'overig_update' THEN x.topic_id ELSE s.ref_id END
             FROM search_index s LEFT JOIN other_topic_updates x ON s.type = 'overig_update' AND x.id = s.ref_id
             WHERE s.search_index MATCH ? AND s.type IN ('overig', 'overig_update')`,
    )
    .join(' INTERSECT ')
  const overig = db
    .prepare(
      `SELECT s.type AS soort, s.ref_id, t.id AS topic_id, t.punt, COALESCE(m.datum, x.datum, t.datum) AS datum,
         ${markeer(2)} AS gemarkeerde_titel, ${markeer(3)} AS tekst
       FROM search_index s
       LEFT JOIN other_topic_updates x ON s.type = 'overig_update' AND x.id = s.ref_id
       LEFT JOIN meetings m ON m.id = x.meeting_id
       JOIN other_topics t ON t.id = CASE s.type WHEN 'overig_update' THEN x.topic_id ELSE s.ref_id END
       LEFT JOIN meetings tm ON tm.id = t.meeting_id
       WHERE s.search_index MATCH ? AND s.type IN ('overig', 'overig_update')
         AND t.id IN (${overigMetAlles})
         AND CASE s.type WHEN 'overig_update' THEN ${bijOverigUpdate.sql}
             ELSE (${bijOnderwerp.sql}) OR EXISTS (
               SELECT 1 FROM other_topic_updates y LEFT JOIN meetings ym ON ym.id = y.meeting_id
               WHERE y.topic_id = t.id AND ${bijAndereOverig.sql}) END
         AND ${punt.length ? '0' : '1'}
       ORDER BY s.type = 'overig_update', datum DESC, s.ref_id DESC
       LIMIT ${MAX_TREFFERS + 1}`,
    )
    .bind(elk, ...een, ...bijOverigUpdate.waarden, ...bijOnderwerp.waarden, ...bijAndereOverig.waarden)

  // Besluiten en ALV-punten zijn een enkele tekst: daarin moeten alle woorden staan.
  const bijLijst = moment('COALESCE(m.datum, COALESCE(d.datum, a.datum))', 'm.type')
  const lijsten = db
    .prepare(
      `SELECT s.type AS soort, s.ref_id, COALESCE(m.datum, d.datum, a.datum) AS datum,
         COALESCE(d.meeting_id, a.meeting_id) AS meeting_id, a.afgehandeld, ${markeer(3)} AS tekst
       FROM search_index s
       LEFT JOIN decisions d ON s.type = 'besluit' AND d.id = s.ref_id
       LEFT JOIN alv_items a ON s.type = 'alv' AND a.id = s.ref_id
       LEFT JOIN meetings m ON m.id = COALESCE(d.meeting_id, a.meeting_id)
       WHERE s.search_index MATCH ? AND s.type IN ('besluit', 'alv')
         AND ${bijLijst.sql} AND ${punt.length ? '0' : '1'}
       ORDER BY datum DESC, s.ref_id DESC LIMIT ${MAX_TREFFERS + 1}`,
    )
    .bind(een.join(' AND '), ...bijLijst.waarden)

  const [p, v, o, l] = await db.batch([punten, vergaderingen, overig, lijsten])
  const rijen = p!.results as Treffer[]
  const overigRijen = o!.results as OverigTreffer[]
  const lijstRijen = l!.results as LijstTreffer[]
  return {
    punten: [...Map.groupBy(rijen.slice(0, MAX_TREFFERS), (t) => t.nummer).values()],
    vergaderingen: v!.results as VergaderingTreffer[],
    overig: [...Map.groupBy(overigRijen.slice(0, MAX_TREFFERS), (t) => t.topic_id).values()],
    besluiten: lijstRijen.filter((t) => t.soort === 'besluit').slice(0, MAX_TREFFERS),
    alv: lijstRijen.filter((t) => t.soort === 'alv').slice(0, MAX_TREFFERS),
    afgekapt: [rijen, overigRijen, lijstRijen].some((r) => r.length > MAX_TREFFERS),
  }
}

/** Iedereen die ooit eigenaar is of was te kiezen, in de vorm van de filterwaarden. */
export const eigenaarKeuzes = async (db: D1Database) =>
  (
    await db
      .prepare(
        `SELECT CAST(id AS TEXT) AS sleutel, naam FROM users u
         WHERE actief = 1 OR EXISTS (SELECT 1 FROM action_item_owners o WHERE o.user_id = u.id)
         UNION ALL
         SELECT * FROM (SELECT 'naam:' || MIN(naam_vrij), MIN(naam_vrij) FROM action_item_owners
                        WHERE naam_vrij IS NOT NULL GROUP BY naam_vrij)
         ORDER BY naam COLLATE NOCASE`,
      )
      .all<{ sleutel: string; naam: string }>()
  ).results

// --- Fragment ---------------------------------------------------------------

export type Deel = { tekst: string; raak: boolean }

/** Maakt van gemarkeerde tekst losse delen, ingekort rond de eerste treffer. */
export function fragment(gemarkeerd: string, voor = 80, totaal = 260): Deel[] {
  const delen: Deel[] = []
  let raak = false
  for (const stuk of gemarkeerd.split(/([\u0002\u0003])/)) {
    if (stuk === BEGIN || stuk === EINDE) raak = stuk === BEGIN
    else if (stuk) delen.push({ tekst: stuk, raak })
  }
  const lengte = delen.reduce((n, d) => n + d.tekst.length, 0)
  if (lengte <= totaal) return delen

  const vol = delen.map((d) => d.tekst).join('')
  let eerste = 0
  for (const d of delen) {
    if (d.raak) break
    eerste += d.tekst.length
  }
  if (eerste >= lengte) eerste = 0
  let van = Math.max(0, eerste - voor)
  // Niet midden in een woord beginnen of eindigen, als er een spatie in de buurt is.
  if (van > 0) {
    const spatie = vol.slice(van, eerste).search(/\s/)
    if (spatie >= 0) van += spatie + 1
  }
  let tot = Math.min(lengte, van + totaal)
  if (tot < lengte) {
    const stuk = vol.slice(van, tot)
    const spatie = Math.max(stuk.lastIndexOf(' '), stuk.lastIndexOf('\n'))
    if (spatie > totaal - 40) tot = van + spatie
  }
  const uit: Deel[] = van > 0 ? [{ tekst: '…', raak: false }] : []
  let positie = 0
  for (const d of delen) {
    const tekst = d.tekst.slice(Math.max(0, van - positie), Math.max(0, tot - positie))
    if (tekst) uit.push({ tekst, raak: d.raak })
    positie += d.tekst.length
  }
  if (tot < lengte) uit.push({ tekst: '…', raak: false })
  return uit
}
