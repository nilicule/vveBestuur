import { Hono, type Context } from 'hono'
import type { Child } from 'hono/jsx'
import { HTTPException } from 'hono/http-exception'
import { dagenTerug, isDatum, toonDatum, toonDatumLang, vandaag } from '../../core/datum.ts'
import { leesFormulier } from '../../core/formulier.ts'
import { afdruk, Melding, pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { mag, vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import { leesPersonen, normaliseer, tekstTeLang } from '../actiepunten/invoer.ts'
import {
  eigenarenSleutel,
  isStatus,
  keuzes,
  keuzeSleutel,
  statusWijzigen,
  tijdlijn,
  toewijzen,
  updateToevoegen,
  voerUit,
  zoek,
} from '../actiepunten/queries.ts'
import { Tekst } from '../actiepunten/verwijzingen.tsx'
import type { Gekozen } from '../actiepunten/views.tsx'
import { huidigeKeuze } from '../actiepunten/views.tsx'
import { haalNotulen } from './notulen.ts'
import { NotulenInhoud, notulenMarkdown, notulenTitel } from './notulen.tsx'
import * as q from './queries.ts'
import {
  Doorlopen,
  SOORT,
  VergaderingFormulier,
  VergaderingLijst,
  type VergaderingInvoer,
} from './views.tsx'

type C = Context<AppEnv>

const lezen = vereist('portaal.lezen')
const schrijven = vereist('vergaderingen.schrijven')
const ID = '/:id{[0-9]+}'
const routes = new Hono<AppEnv>()
const ik = (c: C) => c.get('gebruiker')!
const magSchrijven = (c: C) => mag(ik(c).rol, 'vergaderingen.schrijven')

const bestaatNiet = () => new HTTPException(404, { message: 'Deze vergadering bestaat niet.' })

async function vergaderingUitPad(c: C) {
  const v = await q.zoekVergadering(c.env.DB, Number(c.req.param('id')))
  if (!v) throw bestaatNiet()
  return v
}

routes.get('/', lezen, async (c) =>
  pagina(
    c,
    'Vergaderingen',
    <>
      {magSchrijven(c) && (
        <p>
          <a class="knop" href="/vergaderingen/nieuw">
            Nieuwe vergadering
          </a>
        </p>
      )}
      <VergaderingLijst vergaderingen={await q.alleVergaderingen(c.env.DB)} />
    </>,
  ),
)

// --- Aanmaken, bewerken, verwijderen ----------------------------------------

async function leesVergadering(c: C, huidig: Awaited<ReturnType<typeof q.aanwezigen>>, id?: number) {
  const invoer = await leesFormulier(c, 'datum', 'type', 'notities')
  const personen = await leesPersonen(c, huidig)
  const velden: q.VergaderingVelden = {
    datum: invoer.datum,
    type: invoer.type === 'alv' ? 'alv' : 'bestuur',
    notities: normaliseer(invoer.notities),
  }
  let fout: Child =
    (!isDatum(invoer.datum) && 'Kies een geldige datum.') ||
    (!Object.hasOwn(SOORT, invoer.type) && 'Kies een geldige soort.') ||
    tekstTeLang(velden.notities) ||
    personen.fout ||
    null
  const dubbel = !fout && (await q.zelfdeDag(c.env.DB, velden, id))
  if (dubbel)
    fout = (
      <>
        Er is al een {velden.type === 'alv' ? 'ALV' : 'bestuursvergadering'} op{' '}
        {toonDatumLang(velden.datum)}. <a href={`/vergaderingen/${dubbel.id}`}>Ga naar die vergadering</a>
      </>
    )
  return { invoer, velden, ...personen, fout }
}

async function nieuwPagina(c: C, invoer: VergaderingInvoer, gekozen?: Gekozen, fout?: Child) {
  const { gebruikers } = await keuzes(c.env.DB)
  return pagina(
    c,
    'Nieuwe vergadering',
    <>
      {fout && <Melding>{fout}</Melding>}
      <VergaderingFormulier
        invoer={invoer}
        gebruikers={gebruikers}
        huidig={[]}
        // Meestal is het hele bestuur er, dus dat staat alvast aangevinkt.
        gekozen={gekozen ?? { ids: gebruikers.filter((g) => g.rol !== 'lezer').map((g) => g.id), vrij: '' }}
        knop="Vergadering starten"
        terug="/vergaderingen"
      />
    </>,
    fout ? 400 : 200,
  )
}

routes.get('/nieuw', schrijven, (c) =>
  nieuwPagina(c, { datum: vandaag(), type: 'bestuur', notities: '' }),
)

routes.post('/nieuw', schrijven, async (c) => {
  const f = await leesVergadering(c, [])
  if (f.fout) return nieuwPagina(c, f.invoer, f.gekozen, f.fout)
  try {
    const id = await q.maakVergadering(c.env.DB, ik(c).id, f.velden, f.keuze)
    return c.redirect(`/vergaderingen/${id}/doorlopen`, 303)
  } catch (e) {
    // Een gelijktijdig verzoek was net eerder; nu vindt de controle die vergadering wel.
    const { fout } = await leesVergadering(c, [])
    if (!fout) throw e
    return nieuwPagina(c, f.invoer, f.gekozen, fout)
  }
})

async function bewerkPagina(
  c: C,
  v: q.VergaderingRij,
  huidig: Awaited<ReturnType<typeof q.aanwezigen>>,
  invoer: VergaderingInvoer,
  gekozen: Gekozen,
  fout?: Child,
) {
  const [{ gebruikers }, verwijderbaar] = await Promise.all([keuzes(c.env.DB), q.isLeeg(c.env.DB, v.id)])
  return pagina(
    c,
    'Vergadering bewerken',
    <>
      {fout && <Melding>{fout}</Melding>}
      <VergaderingFormulier
        invoer={invoer}
        gebruikers={gebruikers}
        huidig={huidig}
        gekozen={gekozen}
        knop="Opslaan"
        terug={`/vergaderingen/${v.id}`}
      />
      {verwijderbaar && (
        <form method="post" action={`/vergaderingen/${v.id}/verwijderen`} class="losse-actie">
          <button class="stil">Vergadering verwijderen</button>
        </form>
      )}
    </>,
    fout ? 400 : 200,
  )
}

routes.get(`${ID}/bewerken`, schrijven, async (c) => {
  const v = await vergaderingUitPad(c)
  const huidig = await q.aanwezigen(c.env.DB, v.id)
  return bewerkPagina(c, v, huidig, v, huidigeKeuze(huidig))
})

routes.post(`${ID}/bewerken`, schrijven, async (c) => {
  const v = await vergaderingUitPad(c)
  const huidig = await q.aanwezigen(c.env.DB, v.id)
  const f = await leesVergadering(c, huidig, v.id)
  if (f.fout) return bewerkPagina(c, v, huidig, f.invoer, f.gekozen, f.fout)
  await q.bewerkVergadering(c.env.DB, ik(c).id, v, f.velden, f.keuze)
  return c.redirect(`/vergaderingen/${v.id}`, 303)
})

routes.post(`${ID}/verwijderen`, schrijven, async (c) => {
  const v = await vergaderingUitPad(c)
  if (!(await q.verwijderVergadering(c.env.DB, ik(c).id, v)))
    throw new HTTPException(409, {
      message: 'Aan deze vergadering hangen al updates, dus verwijderen kan niet meer.',
    })
  return c.redirect('/vergaderingen', 303)
})

// --- Doorlopen --------------------------------------------------------------

const naarStop = (id: number, stop: q.Stop | undefined) =>
  stop ? `/vergaderingen/${id}/doorlopen?punt=${stop.nummer}` : `/vergaderingen/${id}`

async function doorloopPagina(
  c: C,
  v: q.VergaderingRij,
  nummer: number,
  fout?: string,
  invoer?: { tekst: string; status: string; gekozen: Gekozen },
) {
  const db = c.env.DB
  const gevonden = await zoek(db, nummer)
  if (!gevonden) throw new HTTPException(404, { message: 'Dit actiepunt bestaat niet.' })
  const [stops, updates, { gebruikers, nummers }] = await Promise.all([
    q.route(db, v.id),
    tijdlijn(db, gevonden.punt.id),
    keuzes(db),
  ])
  return pagina(
    c,
    gevonden.punt.titel,
    <>
      {fout && <Melding>{fout}</Melding>}
      <Doorlopen
        {...gevonden}
        vergadering={v}
        stops={stops}
        updates={updates}
        gebruikers={gebruikers}
        nummers={nummers}
        verder={naarStop(v.id, q.volgendeStop(stops, nummer))}
        invoer={invoer}
        lijsten={mag(ik(c).rol, 'lijsten.schrijven')}
      />
    </>,
    fout ? 400 : 200,
  )
}

routes.get(`${ID}/doorlopen`, schrijven, async (c) => {
  const v = await vergaderingUitPad(c)
  const punt = c.req.query('punt')
  if (punt && /^\d{1,6}$/.test(punt)) return doorloopPagina(c, v, Number(punt))
  return c.redirect(naarStop(v.id, q.volgendeStop(await q.route(c.env.DB, v.id))), 303)
})

routes.post(
  `${ID}/doorlopen/:nummer{[0-9]+}`,
  schrijven,
  vereist('actiepunten.schrijven'),
  vereist('actiepunten.toewijzen'),
  async (c) => {
    const db = c.env.DB
    const v = await vergaderingUitPad(c)
    const nummer = Number(c.req.param('nummer'))
    const gevonden = await zoek(db, nummer)
    if (!gevonden) throw new HTTPException(404, { message: 'Dit actiepunt bestaat niet.' })
    const { punt, eigenaren } = gevonden

    const f = await leesFormulier(c, 'tekst', 'status', 'was_status', 'was_eigenaren')
    const tekst = normaliseer(f.tekst)
    const personen = await leesPersonen(c, eigenaren)
    const fout =
      tekstTeLang(tekst) || (!isStatus(f.status) && 'Kies een geldige status.') || personen.fout
    if (fout || !isStatus(f.status))
      return doorloopPagina(c, v, nummer, fout || 'Kies een geldige status.', {
        tekst: f.tekst,
        status: isStatus(f.status) ? f.status : punt.status,
        gekozen: personen.gekozen,
      })

    // Alleen toepassen wat in dit formulier echt is veranderd. Heeft iemand anders intussen de
    // status of eigenaren gewijzigd, dan draait een verouderd formulier dat niet terug.
    const wijziging = { auteurId: ik(c).id, toelichting: '', vergadering: v }
    const nieuweEigenaren = keuzeSleutel(personen.keuze) !== f.was_eigenaren
    await voerUit(db, [
      ...(nieuweEigenaren ? toewijzen(db, punt, eigenaren, personen.keuze, wijziging) : []),
      ...(f.status !== f.was_status ? statusWijzigen(db, punt, f.status, wijziging) : []),
      ...(tekst ? updateToevoegen(db, punt, tekst, { auteurId: ik(c).id, vergadering: v }) : []),
    ])
    return c.redirect(naarStop(v.id, q.volgendeStop(await q.route(db, v.id), nummer)), 303)
  },
)

// --- Detail en notulen -----------------------------------------------------

async function notulenVoor(c: C) {
  const db = c.env.DB
  const id = Number(c.req.param('id'))
  const [detail, { nummers }] = await Promise.all([q.vergaderingDetail(db, id), keuzes(db)])
  if (!detail) throw bestaatNiet()
  return { ...detail, nummers, notulen: await haalNotulen(db, detail.vergadering) }
}

routes.get(ID, lezen, async (c) => {
  const schrijver = magSchrijven(c)
  const [{ vergadering: v, vorige, volgende, nummers, notulen }, stops] = await Promise.all([
    notulenVoor(c),
    schrijver ? q.route(c.env.DB, Number(c.req.param('id'))) : [],
  ])
  const open = stops.filter((s) => !s.besproken).length
  // Bij een oude vergadering zegt het aantal open punten niets; daar volstaat een gewone link.
  const actueel = v.datum >= dagenTerug(14)
  return pagina(
    c,
    notulenTitel(notulen),
    <>
      <div class="feiten">
        <span>Aanwezig: {v.aanwezigen ?? 'onbekend'}</span>
        {schrijver && <a href={`/vergaderingen/${v.id}/bewerken`}>Bewerken</a>}
        <a href={`/vergaderingen/${v.id}/notulen`}>Notulen afdrukken</a>
        <a href={`/vergaderingen/${v.id}/notulen.md`}>Markdown downloaden</a>
        {schrijver && open > 0 && !actueel && (
          <a href={`/vergaderingen/${v.id}/doorlopen`}>Actiepunten doorlopen</a>
        )}
      </div>
      {v.notities && <Tekst tekst={v.notities} nummers={nummers} />}
      {schrijver && open > 0 && actueel && (
        <p class="rij">
          <a class="knop" href={`/vergaderingen/${v.id}/doorlopen`}>
            Actiepunten doorlopen
          </a>
          <span>{open === 1 ? 'Nog 1 punt niet besproken' : `Nog ${open} punten niet besproken`}</span>
        </p>
      )}
      <NotulenInhoud n={notulen} nummers={nummers} schrijver={schrijver && mag(ik(c).rol, 'lijsten.schrijven')} />
      <nav class="bladeren" aria-label="Andere vergaderingen">
        {vorige ? <a href={`/vergaderingen/${vorige.id}`}>Vorige: {toonDatum(vorige.datum)}</a> : <span />}
        {volgende && <a href={`/vergaderingen/${volgende.id}`}>Volgende: {toonDatum(volgende.datum)}</a>}
      </nav>
    </>,
  )
})

routes.get(`${ID}/notulen`, lezen, async (c) => {
  const { vergadering: v, nummers, notulen } = await notulenVoor(c)
  return afdruk(
    c,
    notulenTitel(notulen),
    <>
      <p class="rij geen-afdruk">
        <button type="button" data-afdrukken hidden>
          Afdrukken
        </button>
        <a href={`/vergaderingen/${v.id}/notulen.md`}>Markdown downloaden</a>
        <a href={`/vergaderingen/${v.id}`}>Terug naar de vergadering</a>
      </p>
      <p>Aanwezig: {v.aanwezigen ?? 'onbekend'}</p>
      {v.notities && <Tekst tekst={v.notities} nummers={nummers} />}
      <NotulenInhoud n={notulen} nummers={nummers} schrijver={false} />
    </>,
  )
})

routes.get(`${ID}/notulen.md`, lezen, async (c) => {
  const { vergadering: v, notulen } = await notulenVoor(c)
  return c.body(notulenMarkdown(notulen), 200, {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Content-Disposition': `attachment; filename="notulen-${v.datum}-${v.type}.md"`,
  })
})

export const vergaderingen: Module = {
  pad: '/vergaderingen',
  routes,
  menu: [{ label: 'Vergaderingen', href: '/vergaderingen', recht: 'portaal.lezen' }],
}
