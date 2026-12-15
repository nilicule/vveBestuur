import type { Context } from 'hono'
import { leesFormulier, leesLijst } from '../../core/formulier.ts'
import type { AppEnv } from '../../core/types.ts'
import { actieveGebruikers, type Eigenaar, type Keuze } from './queries.ts'
import type { Gekozen } from './views.tsx'

// Formulieren sturen \r\n; we bewaren gewone regeleindes.
export const normaliseer = (tekst: string) => tekst.replaceAll('\r\n', '\n').trim()
export const tekstTeLang = (tekst: string) =>
  tekst.length > 10_000 && 'De tekst mag hoogstens 10.000 tekens zijn.'

/** Leest een personenkeuze: aangevinkte gebruikers plus vrije namen. */
export async function leesPersonen(c: Context<AppEnv>, huidig: Eigenaar[]) {
  const { vrij } = await leesFormulier(c, 'vrij')
  const ids = [...new Set((await leesLijst(c, 'gebruiker')).map(Number))]
  const gekozen: Gekozen = { ids, vrij }

  const toegestaan = new Map((await actieveGebruikers(c.env.DB)).map((g) => [g.id, g]))
  for (const e of huidig) if (e.user_id) toegestaan.set(e.user_id, { id: e.user_id, naam: e.naam })
  const gebruikers = ids.flatMap((id) => toegestaan.get(id) ?? [])

  const uniek = new Map<string, string>()
  for (const naam of vrij.split(',').map((n) => n.trim()).filter(Boolean))
    if (!uniek.has(naam.toLowerCase())) uniek.set(naam.toLowerCase(), naam)
  const namen = [...uniek.values()]

  const fout =
    (gebruikers.length !== ids.length && 'Een gekozen gebruiker bestaat niet of is gedeactiveerd.') ||
    (namen.some((n) => n.length > 100) && 'Een naam mag hoogstens 100 tekens zijn.') ||
    (namen.length > 10 && 'Vul hoogstens 10 namen in.') ||
    null
  return { keuze: { gebruikers, vrij: namen } satisfies Keuze, gekozen, fout }
}

/**
 * Waar een formulier na opslaan naartoe mag: alleen het dashboard of de vergaderingmodus.
 * Al het andere wordt genegeerd, dus dit kan geen open redirect worden.
 */
export const veiligTerug = (terug: string | undefined): string | null =>
  terug && /^\/(vergaderingen\/\d+(\/doorlopen\?punt=\d+|#[a-z]+)?)?$/.test(terug) ? terug : null
