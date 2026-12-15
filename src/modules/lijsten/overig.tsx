// Overige besproken punten: een onderwerp met updates, zonder eigenaar of status.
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

export type Onderwerp = {
  id: number
  datum: string
  punt: string
  ingebracht_door: string
  meeting_id: number | null
  meeting_type: 'bestuur' | 'alv' | null
}
export type OnderwerpUpdate = {
  id: number
  topic_id: number
  datum: string
  tekst: string
  meeting_id: number | null
  meeting_type: 'bestuur' | 'alv' | null
  auteur: string | null
}

const ONDERWERP = `SELECT t.id, t.datum, t.punt, t.ingebracht_door, t.meeting_id, m.type AS meeting_type
  FROM other_topics t LEFT JOIN meetings m ON m.id = t.meeting_id`
export const UPDATES = `SELECT x.id, x.topic_id, x.datum, x.tekst, x.meeting_id, m.type AS meeting_type,
    u.naam AS auteur
  FROM other_topic_updates x LEFT JOIN meetings m ON m.id = x.meeting_id
  LEFT JOIN users u ON u.id = x.auteur_id`

const lijst = async (db: D1Database) => {
  const [onderwerpen, laatste] = await db.batch([
    db.prepare(`${ONDERWERP} ORDER BY t.datum DESC, t.id DESC`),
    db.prepare(
      `${UPDATES} WHERE x.id IN (SELECT (SELECT y.id FROM other_topic_updates y WHERE y.topic_id = t.id
                                         ORDER BY y.datum DESC, y.id DESC LIMIT 1)
                                 FROM other_topics t)`,
    ),
  ])
  return {
    onderwerpen: onderwerpen!.results as Onderwerp[],
    laatste: new Map((laatste!.results as OnderwerpUpdate[]).map((u) => [u.topic_id, u])),
  }
}

/** Formulier voor een nieuw punt; ook gebruikt op de pagina van een vergadering. */
export const NieuwOnderwerp = (p: {
  vergaderingen?: Vergadering[]
  vergadering?: number
  terug?: string
  invoer?: { punt: string; ingebracht_door: string; tekst: string }
}) => (
  <form method="post" action="/overig" class="kaart toevoegen">
    {p.terug && <input type="hidden" name="terug" value={p.terug} />}
    {p.vergadering && <input type="hidden" name="vergadering" value={p.vergadering} />}
    <div class="naast">
      <label>
        Onderwerp
        <input name="punt" maxlength={200} required value={p.invoer?.punt} />
      </label>
      <label>
        Ingebracht door
        <input name="ingebracht_door" maxlength={100} placeholder="Mag leeg blijven" value={p.invoer?.ingebracht_door} />
      </label>
    </div>
    <label>
      Wat is er besproken
      <textarea name="tekst" rows={2} maxlength={10000}>
        {p.invoer?.tekst ?? ''}
      </textarea>
    </label>
    {p.vergaderingen && <VergaderingKeuze vergaderingen={p.vergaderingen} />}
    <button>Punt toevoegen</button>
  </form>
)

export const OnderwerpTijdlijn = (p: { updates: OnderwerpUpdate[]; nummers: Nummers; bewerkbaar?: boolean }) => (
  <ol class="tijdlijn">
    {p.updates.map((u) => (
      <li id={`update-${u.id}`}>
        <div>
          <Wanneer {...u} />
        </div>
        <div>
          <Tekst tekst={u.tekst} nummers={p.nummers} />
          <div class="door">
            {u.auteur && <span>{u.auteur}</span>}
            {p.bewerkbaar && <a href={`/overig/${u.topic_id}/updates/${u.id}/bewerken`}>Bewerken</a>}
          </div>
        </div>
      </li>
    ))}
  </ol>
)

const routes = new Hono<AppEnv>()
const lezen = vereist('portaal.lezen')
const schrijven = vereist('lijsten.schrijven')
const ID = '/:id{[0-9]+}'
const ik = (c: C) => c.get('gebruiker')!
const magSchrijven = (c: C) => mag(ik(c).rol, 'lijsten.schrijven')

async function onderwerpUitPad(c: C) {
  const o = await c.env.DB.prepare(`${ONDERWERP} WHERE t.id = ?`).bind(Number(c.req.param('id'))).first<Onderwerp>()
  if (!o) throw new HTTPException(404, { message: 'Dit punt bestaat niet.' })
  return o
}

async function leesOnderwerp(c: C) {
  const f = await leesFormulier(c, 'punt', 'ingebracht_door', 'tekst', 'vergadering', 'terug')
  const velden = { punt: f.punt.trim(), ingebracht_door: f.ingebracht_door.trim(), tekst: normaliseer(f.tekst) }
  const fout =
    (!velden.punt && 'Vul een onderwerp in.') ||
    (velden.punt.length > 200 && 'Het onderwerp mag hoogstens 200 tekens zijn.') ||
    (velden.ingebracht_door.length > 100 && 'Ingebracht door mag hoogstens 100 tekens zijn.') ||
    tekstTeLang(velden.tekst) ||
    undefined
  return { f, velden, fout, vergadering: await vergaderingUitFormulier(c, f.vergadering) }
}

async function lijstPagina(c: C, invoer?: { punt: string; ingebracht_door: string; tekst: string }, fout?: string) {
  const db = c.env.DB
  const [{ onderwerpen, laatste }, { vergaderingen, nummers }] = await Promise.all([lijst(db), vergaderingOpties(db, null)])
  return pagina(
    c,
    'Overige punten',
    <>
      {fout && <Melding>{fout}</Melding>}
      {magSchrijven(c) && <NieuwOnderwerp vergaderingen={vergaderingen} invoer={invoer} />}
      <h2>Alle overige punten</h2>
      {onderwerpen.length === 0 ? (
        <p class="leeg">Nog geen overige punten.</p>
      ) : (
        <ul class="lijstvlak regels">
          {onderwerpen.map((o) => {
            const u = laatste.get(o.id)
            return (
              <li class="regel">
                <Wanneer {...(u ?? o)} />
                <div>
                  <h3>
                    <a href={`/overig/${o.id}`}>{o.punt}</a>
                  </h3>
                  {u && <Tekst tekst={u.tekst} nummers={nummers} />}
                  {o.ingebracht_door && <small>Ingebracht door {o.ingebracht_door}</small>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>,
    fout ? 400 : 200,
  )
}

routes.get('/', lezen, (c) => lijstPagina(c))

routes.post('/', schrijven, async (c) => {
  const db = c.env.DB
  const { f, velden, fout, vergadering } = await leesOnderwerp(c)
  if (fout) return lijstPagina(c, f, fout)
  const datum = vergadering?.datum ?? vandaag()
  const NIEUW = '(SELECT MAX(id) FROM other_topics)'
  const [nieuw] = await db.batch([
    db
      .prepare(
        'INSERT INTO other_topics (datum, punt, ingebracht_door, meeting_id, auteur_id) VALUES (?, ?, ?, ?, ?) RETURNING id',
      )
      .bind(datum, velden.punt, velden.ingebracht_door, vergadering?.id ?? null, ik(c).id),
    ...(velden.tekst
      ? [
          db
            .prepare(
              `INSERT INTO other_topic_updates (topic_id, meeting_id, datum, tekst, auteur_id) VALUES (${NIEUW}, ?, ?, ?, ?)`,
            )
            .bind(vergadering?.id ?? null, datum, velden.tekst, ik(c).id),
        ]
      : []),
    db
      .prepare(`INSERT INTO audit_log (user_id, actie, entiteit, entiteit_id) VALUES (?, 'aangemaakt', 'overig_punt', ${NIEUW})`)
      .bind(ik(c).id),
  ])
  const id = (nieuw!.results[0] as { id: number }).id
  return c.redirect(veiligTerug(f.terug) ?? `/overig/${id}`, 303)
})

async function detailPagina(c: C, o: Onderwerp, tekst = '', fout?: string) {
  const db = c.env.DB
  const [{ results: updates }, { vergaderingen, nummers }] = await Promise.all([
    db.prepare(`${UPDATES} WHERE x.topic_id = ? ORDER BY x.datum DESC, x.id DESC`).bind(o.id).all<OnderwerpUpdate>(),
    vergaderingOpties(db, null),
  ])
  const schrijver = magSchrijven(c)
  return pagina(
    c,
    o.punt,
    <>
      <div class="feiten">
        <span>
          Sinds <Wanneer {...o} />
        </span>
        {o.ingebracht_door && <span>Ingebracht door {o.ingebracht_door}</span>}
        {schrijver && <a href={`/overig/${o.id}/bewerken`}>Bewerken</a>}
      </div>
      {fout && <Melding>{fout}</Melding>}
      {schrijver && (
        <form method="post" action={`/overig/${o.id}/updates`} class="kaart">
          <label>
            Nieuwe update
            <textarea name="tekst" rows={3} maxlength={10000} required>
              {tekst}
            </textarea>
          </label>
          <VergaderingKeuze vergaderingen={vergaderingen} />
          <button>Update toevoegen</button>
        </form>
      )}
      {updates.length === 0 ? (
        <p class="leeg">Nog geen updates.</p>
      ) : (
        <OnderwerpTijdlijn updates={updates} nummers={nummers} bewerkbaar={schrijver} />
      )}
    </>,
    fout ? 400 : 200,
  )
}

routes.get(ID, lezen, async (c) => detailPagina(c, await onderwerpUitPad(c)))

routes.post(`${ID}/updates`, schrijven, async (c) => {
  const db = c.env.DB
  const o = await onderwerpUitPad(c)
  const f = await leesFormulier(c, 'tekst', 'vergadering', 'terug')
  const tekst = normaliseer(f.tekst)
  const fout = (!tekst && 'Vul een update in.') || tekstTeLang(tekst) || undefined
  if (fout) return detailPagina(c, o, f.tekst, fout)
  const vergadering = await vergaderingUitFormulier(c, f.vergadering)
  await db.batch([
    db
      .prepare('INSERT INTO other_topic_updates (topic_id, meeting_id, datum, tekst, auteur_id) VALUES (?, ?, ?, ?, ?)')
      .bind(o.id, vergadering?.id ?? null, vergadering?.datum ?? vandaag(), tekst, ik(c).id),
    auditRegel(db, { userId: ik(c).id, actie: 'update_toegevoegd', entiteit: 'overig_punt', entiteitId: o.id }),
  ])
  return c.redirect(veiligTerug(f.terug) ?? `/overig/${o.id}`, 303)
})

async function bewerkPagina(c: C, o: Onderwerp, invoer: { punt: string; ingebracht_door: string; vergadering: string }, fout?: string) {
  const { vergaderingen } = await vergaderingOpties(c.env.DB, o.meeting_id)
  return pagina(
    c,
    'Punt bewerken',
    <>
      {fout && <Melding>{fout}</Melding>}
      <form method="post" class="kaart">
        <label>
          Onderwerp
          <input name="punt" maxlength={200} required value={invoer.punt} />
        </label>
        <label>
          Ingebracht door
          <input name="ingebracht_door" maxlength={100} value={invoer.ingebracht_door} />
        </label>
        <VergaderingKeuze vergaderingen={vergaderingen} gekozen={invoer.vergadering} leeg="Geen (datum blijft gelijk)" />
        <div class="rij">
          <button>Opslaan</button>
          <a href={`/overig/${o.id}`}>Annuleren</a>
        </div>
      </form>
    </>,
    fout ? 400 : 200,
  )
}

routes.get(`${ID}/bewerken`, schrijven, async (c) => {
  const o = await onderwerpUitPad(c)
  return bewerkPagina(c, o, { ...o, vergadering: String(o.meeting_id ?? '') })
})

routes.post(`${ID}/bewerken`, schrijven, async (c) => {
  const db = c.env.DB
  const o = await onderwerpUitPad(c)
  const { f, velden, fout, vergadering } = await leesOnderwerp(c)
  if (fout) return bewerkPagina(c, o, f, fout)
  await db.batch([
    db
      .prepare('UPDATE other_topics SET punt = ?, ingebracht_door = ?, datum = ?, meeting_id = ? WHERE id = ?')
      .bind(velden.punt, velden.ingebracht_door, vergadering?.datum ?? o.datum, vergadering?.id ?? null, o.id),
    auditRegel(db, { userId: ik(c).id, actie: 'bewerkt', entiteit: 'overig_punt', entiteitId: o.id }),
  ])
  return c.redirect(`/overig/${o.id}`, 303)
})

const UID = `${ID}/updates/:uid{[0-9]+}/bewerken`

async function updateUitPad(c: C) {
  const o = await onderwerpUitPad(c)
  const u = await c.env.DB.prepare('SELECT id, tekst FROM other_topic_updates WHERE id = ? AND topic_id = ?')
    .bind(Number(c.req.param('uid')), o.id)
    .first<{ id: number; tekst: string }>()
  if (!u) throw new HTTPException(404, { message: 'Deze update bestaat niet.' })
  return { o, u }
}

const updatePagina = (c: C, o: Onderwerp, tekst: string, fout?: string) =>
  pagina(
    c,
    'Update bewerken',
    <>
      {fout && <Melding>{fout}</Melding>}
      <p>
        Bij <a href={`/overig/${o.id}`}>{o.punt}</a>
      </p>
      <form method="post" class="kaart">
        <label>
          Update
          <textarea name="tekst" rows={5} maxlength={10000} required>
            {tekst}
          </textarea>
        </label>
        <div class="rij">
          <button>Opslaan</button>
          <a href={`/overig/${o.id}`}>Annuleren</a>
        </div>
      </form>
    </>,
    fout ? 400 : 200,
  )

routes.get(UID, schrijven, async (c) => {
  const { o, u } = await updateUitPad(c)
  return updatePagina(c, o, u.tekst)
})

routes.post(UID, schrijven, async (c) => {
  const db = c.env.DB
  const { o, u } = await updateUitPad(c)
  const ruw = (await leesFormulier(c, 'tekst')).tekst
  const tekst = normaliseer(ruw)
  const fout = (!tekst && 'Vul een update in.') || tekstTeLang(tekst) || undefined
  if (fout) return updatePagina(c, o, ruw, fout)
  await db.batch([
    db.prepare('UPDATE other_topic_updates SET tekst = ? WHERE id = ?').bind(tekst, u.id),
    auditRegel(db, {
      userId: ik(c).id,
      actie: 'update_bewerkt',
      entiteit: 'overig_punt',
      entiteitId: o.id,
      details: { update: u.id, was: u.tekst },
    }),
  ])
  return c.redirect(`/overig/${o.id}#update-${u.id}`, 303)
})

export const overig: Module = {
  pad: '/overig',
  routes,
  menu: [{ label: 'Overige punten', href: '/overig', recht: 'portaal.lezen' }],
}
