import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { toonDatum } from '../../core/datum.ts'
import type { AppEnv } from '../../core/types.ts'
import { keuzes, zoekVergadering, type Vergadering } from '../actiepunten/queries.ts'

/** Een gekozen vergadering moet bestaan; leeg betekent: geen vergadering. */
export async function vergaderingUitFormulier(c: Context<AppEnv>, waarde: string | undefined) {
  if (!waarde) return null
  const gevonden = /^\d{1,9}$/.test(waarde) ? await zoekVergadering(c.env.DB, Number(waarde)) : null
  if (!gevonden) throw new HTTPException(400, { message: 'Deze vergadering bestaat niet.' })
  return gevonden
}

/** De recente vergaderingen, plus de huidige keuze als die ouder is. */
export async function vergaderingOpties(db: D1Database, huidig: number | null) {
  const k = await keuzes(db)
  if (huidig && !k.vergaderingen.some((v) => v.id === huidig)) {
    const oud = await zoekVergadering(db, huidig)
    if (oud) k.vergaderingen.push(oud)
  }
  return k
}

/** Datum, met een link naar de vergadering als die er is. */
export const Wanneer = (p: { datum: string; meeting_id: number | null; meeting_type?: string | null }) => {
  const datum = <time datetime={p.datum}>{toonDatum(p.datum)}</time>
  return p.meeting_id ? (
    <a href={`/vergaderingen/${p.meeting_id}`}>
      {datum}
      {p.meeting_type === 'alv' && ' (ALV)'}
    </a>
  ) : (
    datum
  )
}

export type { Vergadering }
