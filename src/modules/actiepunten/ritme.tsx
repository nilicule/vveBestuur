import { toonDatum, vandaag } from '../../core/datum.ts'
import type { Status } from './queries.ts'

export const AANTAL_RAMEN = 6
/** Vanaf zoveel vergaderingen zonder update noemen we het stilliggen. */
export const STIL_VANAF = 2

export type Raam = { datum: string; stand: 'aan' | 'uit' | 'nvt' | 'vandaag' }
export type Ritme = { ramen: Raam[]; stil: number }

/**
 * Elk raam beslaat de periode van een bestuursvergadering tot de volgende. Het is aan als
 * er in die periode een handgeschreven update was.
 */
export function berekenRitme(
  vergaderdatums: string[],
  punt: { created_at: string; updates: string[] },
  nu = vandaag(),
): Ritme {
  const oplopend = [...vergaderdatums].sort()
  const ramen = oplopend.map((datum, i): Raam => {
    const volgende = oplopend[i + 1]
    const inPeriode = (d: string) => d >= datum && (!volgende || d < volgende)
    if (punt.updates.some(inPeriode)) return { datum, stand: 'aan' }
    // Ontstaan na deze vergadering, of tijdens: dan valt er nog niets stil te liggen.
    if (punt.created_at >= datum) return { datum, stand: 'nvt' }
    // Een vergadering van vandaag loopt nog; die telt pas vanaf morgen als stil.
    return { datum, stand: datum >= nu ? 'vandaag' : 'uit' }
  })
  const geweest = ramen.filter((r) => r.stand !== 'vandaag')
  let stil = 0
  while (geweest.at(-1 - stil)?.stand === 'uit') stil++
  return { ramen, stil }
}

/** Ritmes van alle lopende punten in een batch: geen query per punt. */
export async function haalRitmes(db: D1Database) {
  const [vergaderingen, updates] = await db.batch([
    db
      .prepare(
        `SELECT DISTINCT datum FROM meetings WHERE type = 'bestuur' AND datum <= ?
         ORDER BY datum DESC LIMIT ?`,
      )
      .bind(vandaag(), AANTAL_RAMEN),
    // Alleen updates die in een raam kunnen vallen, niet de hele historie.
    db
      .prepare(
        `SELECT DISTINCT x.action_item_id AS id, COALESCE(m.datum, x.datum) AS datum
         FROM action_item_updates x LEFT JOIN meetings m ON m.id = x.meeting_id
         WHERE x.soort = 'tekst' AND COALESCE(m.datum, x.datum) >= (
           SELECT MIN(datum) FROM (
             SELECT DISTINCT datum FROM meetings WHERE type = 'bestuur' AND datum <= ?
             ORDER BY datum DESC LIMIT ?))`,
      )
      .bind(vandaag(), AANTAL_RAMEN),
  ])
  const datums = ((vergaderingen?.results ?? []) as { datum: string }[]).map((v) => v.datum)
  const perPunt = Map.groupBy((updates?.results ?? []) as { id: number; datum: string }[], (u) => u.id)
  return (punt: { id: number; created_at: string }) =>
    berekenRitme(datums, {
      created_at: punt.created_at,
      updates: perPunt.get(punt.id)?.map((u) => u.datum) ?? [],
    })
}

/** On hold is een bewuste keuze, dus dat noemen we geen stilstand. */
export const ligtStil = (punt: { status: Status }, ritme: Ritme) =>
  punt.status === 'open' && ritme.stil >= STIL_VANAF

export const StilBadge = ({ punt, ritme }: { punt: { status: Status }; ritme: Ritme }) =>
  ligtStil(punt, ritme) ? (
    <span class="badge stilstand">
      Ligt {ritme.stil === AANTAL_RAMEN ? `${ritme.stil} of meer` : ritme.stil} vergaderingen stil
    </span>
  ) : null

const STAND = { aan: 'update', uit: 'geen update', nvt: 'bestond nog niet', vandaag: 'nog niet besproken' }

export const Ramen = ({ ritme }: { ritme: Ritme }) => {
  const aan = ritme.ramen.filter((r) => r.stand === 'aan').length
  const telbaar = ritme.ramen.filter((r) => r.stand === 'aan' || r.stand === 'uit').length
  if (!ritme.ramen.length) return null
  return (
    <div
      class="ramen"
      role="img"
      aria-label={`Update bij ${aan} van de laatste ${telbaar} bestuursvergaderingen`}
    >
      {ritme.ramen.map((r) => (
        <span class={`raam ${r.stand === 'vandaag' ? 'nvt' : r.stand}`} title={`${toonDatum(r.datum)}: ${STAND[r.stand]}`} />
      ))}
    </div>
  )
}

export const RamenUitleg = () => (
  <p class="uitleg">
    <span>Elk raam is een bestuursvergadering, de nieuwste rechts.</span>
    <span>
      <i class="raam aan" /> update
    </span>
    <span>
      <i class="raam uit" /> stil
    </span>
    <span>
      <i class="raam nvt" /> nog niet aan de orde
    </span>
  </p>
)
