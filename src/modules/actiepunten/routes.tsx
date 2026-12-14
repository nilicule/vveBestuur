import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { leesFormulier } from '../../core/formulier.ts'
import { Melding, pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { mag, vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import { leesPersonen, normaliseer, tekstTeLang, veiligTerug } from './invoer.ts'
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

/** Terug naar waar het formulier vandaan kwam, of anders naar het actiepunt. */
const naWijziging = async (c: C, nummer: number) =>
  c.redirect(veiligTerug((await leesFormulier(c, 'terug')).terug) ?? `/actiepunten/${nummer}`, 303)

// --- Invoer lezen en controleren --------------------------------------------

async function puntUitPad(c: C) {
  const gevonden = await q.zoek(c.env.DB, Number(c.req.param('nummer')))
  if (!gevonden) throw new HTTPException(404, { message: 'Dit actiepunt bestaat niet.' })
  return gevonden
}

/** Een gekozen vergadering moet bestaan; leeg betekent: geen vergadering. */
const leesVergadering = async (c: C) =>
  vergaderingVoor(c, (await leesFormulier(c, 'vergadering')).vergadering)

async function vergaderingVoor(c: C, vergadering: string | undefined) {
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
  const [gebruikers, vergadering] = await Promise.all([
    q.actieveGebruikers(c.env.DB),
    vergaderingVoor(c, c.req.query('vergadering')),
  ])
  return pagina(
    c,
    'Nieuw actiepunt',
    <>
      {fout && <Melding>{fout}</Melding>}
      <PuntFormulier
        invoer={invoer}
        eigenaren={{ gebruikers, gekozen }}
        terug={vergadering ? `/vergaderingen/${vergadering.id}/doorlopen` : '/actiepunten'}
      />
    </>,
    fout ? 400 : 200,
  )
}

// Met ?vergadering=<id> hoort het nieuwe punt bij die vergadering en ga je daarna verder in de modus.
routes.get('/nieuw', schrijven, (c) =>
  nieuwPagina(c, { titel: '', beschrijving: '', prio: '2' }, { ids: [], vrij: '' }),
)

routes.post('/nieuw', schrijven, toewijzen, async (c) => {
  const { invoer, velden, fout } = await leesPunt(c)
  const eigenaren = await leesPersonen(c, [])
  const probleem = fout ?? eigenaren.fout
  if (probleem) return nieuwPagina(c, invoer, eigenaren.gekozen, probleem)
  const vergadering = await vergaderingVoor(c, c.req.query('vergadering'))
  const nummer = await q.maakAan(c.env.DB, ik(c).id, velden, eigenaren.keuze, vergadering)
  return vergadering
    ? c.redirect(`/vergaderingen/${vergadering.id}/doorlopen?punt=${nummer}`, 303)
    : naarPunt(c, nummer)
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
  const wijziging = { auteurId: ik(c).id, vergadering: await leesVergadering(c) }
  await q.voerUit(c.env.DB, q.updateToevoegen(c.env.DB, g.punt, tekst, wijziging))
  return naWijziging(c, g.punt.nummer)
})

async function updateUitPad(c: C) {
  const { punt } = await puntUitPad(c)
  const update = await q.zoekUpdate(c.env.DB, punt.id, Number(c.req.param('id')))
  if (!update) throw new HTTPException(404, { message: 'Deze update bestaat niet.' })
  return { punt, update }
}

const updatePagina = (c: C, punt: q.Actiepunt, tekst: string, terug: string | undefined, fout?: string) =>
  pagina(
    c,
    `Update bij “${punt.titel}” bewerken`,
    <>
      {fout && <Melding>{fout}</Melding>}
      <UpdateFormulier tekst={tekst} terug={veiligTerug(terug) ?? `/actiepunten/${punt.nummer}`} />
    </>,
    fout ? 400 : 200,
  )

routes.get(`${PUNT}/updates/:id{[0-9]+}/bewerken`, schrijven, async (c) => {
  const { punt, update } = await updateUitPad(c)
  return updatePagina(c, punt, update.tekst, c.req.query('terug'))
})

routes.post(`${PUNT}/updates/:id{[0-9]+}/bewerken`, schrijven, async (c) => {
  const { punt, update } = await updateUitPad(c)
  const f = await leesFormulier(c, 'tekst', 'terug')
  const tekst = normaliseer(f.tekst)
  const fout = (!tekst && 'Vul een tekst in.') || tekstTeLang(tekst)
  if (fout) return updatePagina(c, punt, tekst, f.terug, fout)
  if (tekst !== update.tekst) await q.bewerkUpdate(c.env.DB, ik(c).id, update, tekst)
  return naWijziging(c, punt.nummer)
})

const leesToelichting = async (c: C) =>
  normaliseer((await leesFormulier(c, 'toelichting')).toelichting).slice(0, 2000)

routes.post(`${PUNT}/status`, schrijven, async (c) => {
  const g = await puntUitPad(c)
  const { status } = await leesFormulier(c, 'status')
  if (!q.isStatus(status)) return detailPagina(c, g, 'Kies een geldige status.')
  await q.voerUit(
    c.env.DB,
    q.statusWijzigen(c.env.DB, g.punt, status, {
      auteurId: ik(c).id,
      toelichting: await leesToelichting(c),
      vergadering: await leesVergadering(c),
    }),
  )
  return naWijziging(c, g.punt.nummer)
})

routes.post(`${PUNT}/eigenaren`, toewijzen, async (c) => {
  const g = await puntUitPad(c)
  const { keuze, gekozen, fout } = await leesPersonen(c, g.eigenaren)
  const toelichting = await leesToelichting(c)
  if (fout) return detailPagina(c, g, fout, { gekozen, toelichting })
  await q.voerUit(
    c.env.DB,
    q.toewijzen(c.env.DB, g.punt, g.eigenaren, keuze, {
      auteurId: ik(c).id,
      toelichting,
      vergadering: await leesVergadering(c),
    }),
  )
  return naWijziging(c, g.punt.nummer)
})

export const actiepunten: Module = {
  pad: '/actiepunten',
  routes,
  menu: [{ label: 'Actiepunten', href: '/actiepunten', recht: 'portaal.lezen' }],
}
