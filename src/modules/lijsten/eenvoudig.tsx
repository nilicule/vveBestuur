// Besluiten en ALV-punten: een tekst met een datum, eventueel bij een vergadering.
import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { auditRegel } from '../../core/audit.ts'
import { vandaag } from '../../core/datum.ts'
import { leesFormulier } from '../../core/formulier.ts'
import { Melding, pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { mag, vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import { normaliseer, tekstTeLang, veiligTerug } from '../actiepunten/invoer.ts'
import { Tekst, type Nummers } from '../actiepunten/verwijzingen.tsx'
import { VergaderingKeuze } from '../actiepunten/views.tsx'
import { vergaderingOpties, vergaderingUitFormulier, Wanneer, type Vergadering } from './gedeeld.tsx'

type C = Context<AppEnv>

export type Config = {
  pad: string
  tabel: 'decisions' | 'alv_items'
  kolom: 'besluit' | 'punt'
  entiteit: string
  titel: string
  /** "Besluit", "Punt": label van het tekstveld. */
  veld: string
  knop: string
  leeg: string
  menu: string
  /** ALV-punten kun je afhandelen; besluiten niet. */
  afhandelen: boolean
}

export type Rij = {
  id: number
  datum: string
  tekst: string
  afgehandeld: string | null
  meeting_id: number | null
  meeting_type: 'bestuur' | 'alv' | null
}

// Tabel- en kolomnamen komen uit de vaste configuratie hieronder, nooit uit invoer.
const kolommen = (k: Config) =>
  `t.id, t.datum, t.${k.kolom} AS tekst, ${k.afhandelen ? 't.afgehandeld' : 'NULL'} AS afgehandeld,
   t.meeting_id, m.type AS meeting_type
   FROM ${k.tabel} t LEFT JOIN meetings m ON m.id = t.meeting_id`

export const alles = async (db: D1Database, k: Config) =>
  (await db.prepare(`SELECT ${kolommen(k)} ORDER BY t.datum DESC, t.id DESC`).all<Rij>()).results

const een = (db: D1Database, k: Config, id: number) =>
  db.prepare(`SELECT ${kolommen(k)} WHERE t.id = ?`).bind(id).first<Rij>()

/** Formulier om er een toe te voegen; ook gebruikt op de pagina van een vergadering. */
export const NieuwFormulier = (p: {
  k: Config
  vergaderingen?: Vergadering[]
  vergadering?: number
  terug?: string
  tekst?: string
}) => (
  <form method="post" action={p.k.pad} class="kaart toevoegen">
    {p.terug && <input type="hidden" name="terug" value={p.terug} />}
    {p.vergadering && <input type="hidden" name="vergadering" value={p.vergadering} />}
    <label>
      {p.k.veld}
      <textarea name="tekst" rows={2} maxlength={10000} required>
        {p.tekst ?? ''}
      </textarea>
    </label>
    {p.vergaderingen && <VergaderingKeuze vergaderingen={p.vergaderingen} />}
    <button>{p.k.knop}</button>
  </form>
)

/** Een regel in een lijst; ook gebruikt in de notulen. */
export const Regel = (p: { k: Config; rij: Rij; nummers: Nummers; schrijver: boolean; terug?: string }) => (
  <li class="regel">
    <Wanneer {...p.rij} />
    <Tekst tekst={p.rij.tekst} nummers={p.nummers} />
    {p.schrijver && (
      <div class="rij acties">
        <a href={`${p.k.pad}/${p.rij.id}/bewerken${p.terug ? `?terug=${encodeURIComponent(p.terug)}` : ''}`}>
          Bewerken
        </a>
        {p.k.afhandelen && (
          <form method="post" action={`${p.k.pad}/${p.rij.id}/afhandelen`}>
            {p.terug && <input type="hidden" name="terug" value={p.terug} />}
            <button class="stil">{p.rij.afgehandeld ? 'Weer openzetten' : 'Afgehandeld'}</button>
          </form>
        )}
      </div>
    )}
  </li>
)

export function maakLijst(k: Config): Module {
  const routes = new Hono<AppEnv>()
  const lezen = vereist('portaal.lezen')
  const schrijven = vereist('lijsten.schrijven')
  const ID = '/:id{[0-9]+}'
  const ik = (c: C) => c.get('gebruiker')!

  async function rijUitPad(c: C) {
    const rij = await een(c.env.DB, k, Number(c.req.param('id')))
    if (!rij) throw new HTTPException(404, { message: 'Dit staat niet (meer) in de lijst.' })
    return rij
  }

  async function lijstPagina(c: C, invoer = '', fout?: string, van?: { vergadering?: number; terug?: string }) {
    const db = c.env.DB
    const schrijver = mag(ik(c).rol, 'lijsten.schrijven')
    const [rijen, { vergaderingen, nummers }] = await Promise.all([alles(db, k), vergaderingOpties(db, null)])
    const lijst = (r: Rij[], leeg: string) =>
      r.length === 0 ? (
        <p class="leeg">{leeg}</p>
      ) : (
        <ul class="lijstvlak regels">
          {r.map((rij) => (
            <Regel k={k} rij={rij} nummers={nummers} schrijver={schrijver} />
          ))}
        </ul>
      )
    return pagina(
      c,
      k.titel,
      <>
        {fout && <Melding>{fout}</Melding>}
        {schrijver &&
          (van?.terug ? (
            // Kwam van een vergadering: daar hoort het bij, en daarheen gaat het na opslaan.
            <NieuwFormulier k={k} vergadering={van.vergadering} terug={van.terug} tekst={invoer} />
          ) : (
            <NieuwFormulier k={k} vergaderingen={vergaderingen} tekst={invoer} />
          ))}
        {k.afhandelen ? (
          <>
            <h2>Nog meenemen</h2>
            {lijst(rijen.filter((r) => !r.afgehandeld), k.leeg)}
            <h2>Afgehandeld</h2>
            {lijst(rijen.filter((r) => r.afgehandeld), 'Nog niets afgehandeld.')}
          </>
        ) : (
          <>
            <h2>Alle {k.titel.toLowerCase()}</h2>
            {lijst(rijen, k.leeg)}
          </>
        )}
      </>,
      fout ? 400 : 200,
    )
  }

  async function leesInvoer(c: C) {
    const f = await leesFormulier(c, 'tekst', 'vergadering', 'terug')
    const tekst = normaliseer(f.tekst)
    const fout = (!tekst && `Vul ${k.veld.toLowerCase()} in.`) || tekstTeLang(tekst) || undefined
    return { f, tekst, fout, vergadering: await vergaderingUitFormulier(c, f.vergadering) }
  }

  routes.get('/', lezen, (c) => lijstPagina(c))

  routes.post('/', schrijven, async (c) => {
    const db = c.env.DB
    const { f, tekst, fout, vergadering } = await leesInvoer(c)
    if (fout) return lijstPagina(c, f.tekst, fout, { vergadering: vergadering?.id, terug: veiligTerug(f.terug) ?? undefined })
    await db.batch([
      db
        .prepare(`INSERT INTO ${k.tabel} (datum, ${k.kolom}, meeting_id, auteur_id) VALUES (?, ?, ?, ?)`)
        .bind(vergadering?.datum ?? vandaag(), tekst, vergadering?.id ?? null, ik(c).id),
      db
        .prepare(
          `INSERT INTO audit_log (user_id, actie, entiteit, entiteit_id)
           VALUES (?, 'aangemaakt', ?, (SELECT MAX(id) FROM ${k.tabel}))`,
        )
        .bind(ik(c).id, k.entiteit),
    ])
    return c.redirect(veiligTerug(f.terug) ?? k.pad, 303)
  })

  async function bewerkPagina(c: C, rij: Rij, tekst: string, gekozen: string, terug: string | null, fout?: string) {
    const { vergaderingen } = await vergaderingOpties(c.env.DB, rij.meeting_id)
    return pagina(
      c,
      `${k.veld} bewerken`,
      <>
        {fout && <Melding>{fout}</Melding>}
        <form method="post" class="kaart">
          {terug && <input type="hidden" name="terug" value={terug} />}
          <label>
            {k.veld}
            <textarea name="tekst" rows={4} maxlength={10000} required>
              {tekst}
            </textarea>
          </label>
          <VergaderingKeuze vergaderingen={vergaderingen} gekozen={gekozen} leeg="Geen (datum blijft gelijk)" />
          <div class="rij">
            <button>Opslaan</button>
            <a href={terug ?? k.pad}>Annuleren</a>
          </div>
        </form>
        <form method="post" action={`${k.pad}/${rij.id}/verwijderen`} class="losse-actie">
          <button class="stil">Verwijderen</button>
        </form>
      </>,
      fout ? 400 : 200,
    )
  }

  routes.get(`${ID}/bewerken`, schrijven, async (c) => {
    const rij = await rijUitPad(c)
    return bewerkPagina(c, rij, rij.tekst, String(rij.meeting_id ?? ''), veiligTerug(c.req.query('terug')))
  })

  routes.post(`${ID}/bewerken`, schrijven, async (c) => {
    const db = c.env.DB
    const rij = await rijUitPad(c)
    const { f, tekst, fout, vergadering } = await leesInvoer(c)
    if (fout) return bewerkPagina(c, rij, f.tekst, f.vergadering, veiligTerug(f.terug), fout)
    await db.batch([
      db
        .prepare(`UPDATE ${k.tabel} SET ${k.kolom} = ?, datum = ?, meeting_id = ? WHERE id = ?`)
        .bind(tekst, vergadering?.datum ?? rij.datum, vergadering?.id ?? null, rij.id),
      auditRegel(db, { userId: ik(c).id, actie: 'bewerkt', entiteit: k.entiteit, entiteitId: rij.id }),
    ])
    return c.redirect(veiligTerug(f.terug) ?? k.pad, 303)
  })

  routes.post(`${ID}/verwijderen`, schrijven, async (c) => {
    const db = c.env.DB
    const rij = await rijUitPad(c)
    await db.batch([
      db.prepare(`DELETE FROM ${k.tabel} WHERE id = ?`).bind(rij.id),
      auditRegel(db, {
        userId: ik(c).id,
        actie: 'verwijderd',
        entiteit: k.entiteit,
        entiteitId: rij.id,
        details: { datum: rij.datum, tekst: rij.tekst },
      }),
    ])
    return c.redirect(k.pad, 303)
  })

  if (k.afhandelen)
    routes.post(`${ID}/afhandelen`, schrijven, async (c) => {
      const db = c.env.DB
      const rij = await rijUitPad(c)
      const nieuw = rij.afgehandeld ? null : vandaag()
      await db.batch([
        db.prepare(`UPDATE ${k.tabel} SET afgehandeld = ? WHERE id = ?`).bind(nieuw, rij.id),
        auditRegel(db, {
          userId: ik(c).id,
          actie: nieuw ? 'afgehandeld' : 'heropend',
          entiteit: k.entiteit,
          entiteitId: rij.id,
        }),
      ])
      return c.redirect(veiligTerug((await leesFormulier(c, 'terug')).terug) ?? k.pad, 303)
    })

  return { pad: k.pad, routes, menu: [{ label: k.menu, href: k.pad, recht: 'portaal.lezen' }] }
}

export const BESLUITEN: Config = {
  pad: '/besluiten',
  tabel: 'decisions',
  kolom: 'besluit',
  entiteit: 'besluit',
  titel: 'Besluiten',
  veld: 'Besluit',
  knop: 'Besluit vastleggen',
  leeg: 'Nog geen besluiten.',
  menu: 'Besluiten',
  afhandelen: false,
}

export const ALV: Config = {
  pad: '/alv',
  tabel: 'alv_items',
  kolom: 'punt',
  entiteit: 'alv_punt',
  titel: 'Meenemen naar de ALV',
  veld: 'Punt voor de ALV',
  knop: 'Punt toevoegen',
  leeg: 'Er staat niets klaar voor de volgende ALV.',
  menu: 'ALV-punten',
  afhandelen: true,
}

export const besluiten = maakLijst(BESLUITEN)
export const alv = maakLijst(ALV)
