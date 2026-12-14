import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { leesFormulier, leesLijst } from '../../core/formulier.ts'
import { Melding, pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { mag, vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import * as q from './queries.ts'
import { haalRitmes } from './ritme.tsx'
import {
  Detail,
  Overzicht,
  PuntFormulier,
  UpdateFormulier,
  type Concept,
  type Gekozen,
  type PuntInvoer,
} from './views.tsx'

type C = Context<AppEnv>

const lezen = vereist('portaal.lezen')
const schrijven = vereist('actiepunten.schrijven')
const toewijzen = vereist('actiepunten.toewijzen')
const PUNT = '/:nummer{[0-9]+}'

const routes = new Hono<AppEnv>()
const ik = (c: C) => c.get('gebruiker')!
const naarPunt = (c: C, nummer: number) => c.redirect(`/actiepunten/${nummer}`, 303)

/** Snelle acties op het dashboard keren daar terug. Alleen dat ene pad, dus geen open redirect. */
const naWijziging = async (c: C, nummer: number) =>
  (await leesFormulier(c, 'terug')).terug === '/' ? c.redirect('/', 303) : naarPunt(c, nummer)

// --- Invoer lezen en controleren --------------------------------------------

async function puntUitPad(c: C) {
  const gevonden = await q.zoek(c.env.DB, Number(c.req.param('nummer')))
  if (!gevonden) throw new HTTPException(404, { message: 'Dit actiepunt bestaat niet.' })
  return gevonden
}

/** Een gekozen vergadering moet bestaan; leeg betekent: geen vergadering. */
async function leesVergadering(c: C) {
  const { vergadering } = await leesFormulier(c, 'vergadering')
  if (!vergadering) return null
  const gevonden = await q.zoekVergadering(c.env.DB, Number(vergadering))
  if (!gevonden) throw new HTTPException(400, { message: 'Deze vergadering bestaat niet.' })
  return gevonden
}

async function leesPunt(c: C): Promise<{ invoer: PuntInvoer; velden: q.Velden; fout: string | null }> {
  const invoer = await leesFormulier(c, 'titel', 'beschrijving', 'prio')
  const titel = invoer.titel.trim()
  const beschrijving = normaliseer(invoer.beschrijving)
  const fout =
    (!titel && 'Vul een titel in.') ||
    (titel.length > 200 && 'De titel mag hoogstens 200 tekens zijn.') ||
    tekstTeLang(beschrijving) ||
    (!['1', '2'].includes(invoer.prio) && 'Kies prio 1 of 2.') ||
    null
  return {
    invoer,
    velden: { titel, beschrijving, prio: invoer.prio === '1' ? 1 : 2 },
    fout,
  }
}

// Formulieren sturen \r\n; we bewaren gewone regeleindes.
const normaliseer = (tekst: string) => tekst.replaceAll('\r\n', '\n').trim()
const tekstTeLang = (tekst: string) =>
  tekst.length > 10_000 && 'De tekst mag hoogstens 10.000 tekens zijn.'

async function leesEigenaren(c: C, huidig: q.Eigenaar[]) {
  const { vrij } = await leesFormulier(c, 'vrij')
  const ids = [...new Set((await leesLijst(c, 'gebruiker')).map(Number))]
  const gekozen: Gekozen = { ids, vrij }

  const toegestaan = new Map((await q.actieveGebruikers(c.env.DB)).map((g) => [g.id, g]))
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
  return { keuze: { gebruikers, vrij: namen } satisfies q.Keuze, gekozen, fout }
}

// --- Overzicht --------------------------------------------------------------

routes.get('/', lezen, async (c) => {
  const { eigenaar = '', status, prio } = c.req.query()
  const filter: q.Filter = {
    eigenaar: /^(\d+|geen|naam:.+)$/.test(eigenaar) ? eigenaar : '',
    status: q.isStatus(status) || status === 'alle' ? status : 'lopend',
    prio: prio === '1' ? 1 : prio === '2' ? 2 : null,
  }
  const [gegevens, ritmeVan] = await Promise.all([
    q.lijst(c.env.DB, filter),
    haalRitmes(c.env.DB),
  ])
  return pagina(
    c,
    filter.status === 'lopend' ? 'Alle open taken' : 'Actiepunten',
    <Overzicht
      {...gegevens}
      filter={filter}
      ritmeVan={ritmeVan}
      magSchrijven={mag(ik(c).rol, 'actiepunten.schrijven')}
    />,
  )
})

// --- Aanmaken en bewerken ---------------------------------------------------

async function nieuwPagina(c: C, invoer: PuntInvoer, gekozen: Gekozen, fout?: string) {
  const gebruikers = await q.actieveGebruikers(c.env.DB)
  return pagina(
    c,
    'Nieuw actiepunt',
    <>
      {fout && <Melding>{fout}</Melding>}
      <PuntFormulier
        invoer={invoer}
        eigenaren={{ gebruikers, gekozen }}
        terug="/actiepunten"
      />
    </>,
    fout ? 400 : 200,
  )
}

routes.get('/nieuw', schrijven, (c) =>
  nieuwPagina(c, { titel: '', beschrijving: '', prio: '2' }, { ids: [], vrij: '' }),
)

routes.post('/nieuw', schrijven, toewijzen, async (c) => {
  const { invoer, velden, fout } = await leesPunt(c)
  const eigenaren = await leesEigenaren(c, [])
  const probleem = fout ?? eigenaren.fout
  if (probleem) return nieuwPagina(c, invoer, eigenaren.gekozen, probleem)
  return naarPunt(c, await q.maakAan(c.env.DB, ik(c).id, velden, eigenaren.keuze))
})

const bewerkPagina = (c: C, punt: q.Actiepunt, invoer: PuntInvoer, fout?: string) =>
  pagina(
    c,
    'Actiepunt bewerken',
    <>
      {fout && <Melding>{fout}</Melding>}
      <PuntFormulier invoer={invoer} terug={`/actiepunten/${punt.nummer}`} />
    </>,
    fout ? 400 : 200,
  )

routes.get(`${PUNT}/bewerken`, schrijven, async (c) => {
  const { punt } = await puntUitPad(c)
  return bewerkPagina(c, punt, { ...punt, prio: String(punt.prio) })
})

routes.post(`${PUNT}/bewerken`, schrijven, async (c) => {
  const { punt } = await puntUitPad(c)
  const { invoer, velden, fout } = await leesPunt(c)
  if (fout) return bewerkPagina(c, punt, invoer, fout)
  await q.bewerk(c.env.DB, ik(c).id, punt, velden)
  return naarPunt(c, punt.nummer)
})

// --- Detail, updates, status en toewijzen -----------------------------------

type Gevonden = Awaited<ReturnType<typeof puntUitPad>>

async function detailPagina(c: C, g: Gevonden, fout?: string, concept: Concept = {}) {
  const [keuzes, ritmeVan, updates] = await Promise.all([
    q.keuzes(c.env.DB),
    haalRitmes(c.env.DB),
    q.tijdlijn(c.env.DB, g.punt.id),
  ])
  const { rol } = ik(c)
  return pagina(
    c,
    g.punt.titel,
    <>
      {fout && <Melding>{fout}</Melding>}
      <Detail
        {...g}
        {...keuzes}
        updates={updates}
        ritme={ritmeVan(g.punt)}
        magSchrijven={mag(rol, 'actiepunten.schrijven')}
        magToewijzen={mag(rol, 'actiepunten.toewijzen')}
        concept={concept}
      />
    </>,
    fout ? 400 : 200,
  )
}

routes.get(PUNT, lezen, async (c) => detailPagina(c, await puntUitPad(c)))

routes.post(`${PUNT}/updates`, schrijven, async (c) => {
  const g = await puntUitPad(c)
  const f = await leesFormulier(c, 'tekst', 'vergadering')
  const tekst = normaliseer(f.tekst)
  const fout = (!tekst && 'Vul een tekst in.') || tekstTeLang(tekst)
  if (fout) return detailPagina(c, g, fout, f)
  await q.voegUpdateToe(c.env.DB, ik(c).id, g.punt, tekst, await leesVergadering(c))
  return naWijziging(c, g.punt.nummer)
})

async function updateUitPad(c: C) {
  const { punt } = await puntUitPad(c)
  const update = await q.zoekUpdate(c.env.DB, punt.id, Number(c.req.param('id')))
  if (!update) throw new HTTPException(404, { message: 'Deze update bestaat niet.' })
  return { punt, update }
}

const updatePagina = (c: C, punt: q.Actiepunt, tekst: string, fout?: string) =>
  pagina(
    c,
    `Update bij “${punt.titel}” bewerken`,
    <>
      {fout && <Melding>{fout}</Melding>}
      <UpdateFormulier tekst={tekst} terug={`/actiepunten/${punt.nummer}`} />
    </>,
    fout ? 400 : 200,
  )

routes.get(`${PUNT}/updates/:id{[0-9]+}/bewerken`, schrijven, async (c) => {
  const { punt, update } = await updateUitPad(c)
  return updatePagina(c, punt, update.tekst)
})

routes.post(`${PUNT}/updates/:id{[0-9]+}/bewerken`, schrijven, async (c) => {
  const { punt, update } = await updateUitPad(c)
  const tekst = normaliseer((await leesFormulier(c, 'tekst')).tekst)
  const fout = (!tekst && 'Vul een tekst in.') || tekstTeLang(tekst)
  if (fout) return updatePagina(c, punt, tekst, fout)
  if (tekst !== update.tekst) await q.bewerkUpdate(c.env.DB, ik(c).id, update, tekst)
  return naarPunt(c, punt.nummer)
})

const leesToelichting = async (c: C) =>
  normaliseer((await leesFormulier(c, 'toelichting')).toelichting).slice(0, 2000)

routes.post(`${PUNT}/status`, schrijven, async (c) => {
  const g = await puntUitPad(c)
  const { status } = await leesFormulier(c, 'status')
  if (!q.isStatus(status)) return detailPagina(c, g, 'Kies een geldige status.')
  await q.wijzigStatus(c.env.DB, g.punt, status, {
    auteurId: ik(c).id,
    toelichting: await leesToelichting(c),
    vergadering: await leesVergadering(c),
  })
  return naWijziging(c, g.punt.nummer)
})

routes.post(`${PUNT}/eigenaren`, toewijzen, async (c) => {
  const g = await puntUitPad(c)
  const { keuze, gekozen, fout } = await leesEigenaren(c, g.eigenaren)
  const toelichting = await leesToelichting(c)
  if (fout) return detailPagina(c, g, fout, { gekozen, toelichting })
  await q.wijsToe(c.env.DB, g.punt, g.eigenaren, keuze, {
    auteurId: ik(c).id,
    toelichting,
    vergadering: await leesVergadering(c),
  })
  return naWijziging(c, g.punt.nummer)
})

export const actiepunten: Module = {
  pad: '/actiepunten',
  routes,
  menu: [{ label: 'Actiepunten', href: '/actiepunten', recht: 'portaal.lezen' }],
}
