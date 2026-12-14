import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { toonDatum, toonDatumLang } from '../../core/datum.ts'
import { pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import { keuzes } from '../actiepunten/queries.ts'
import { Tekst } from '../actiepunten/verwijzingen.tsx'
import { alleVergaderingen, vergaderingDetail, type VergaderingRij } from './queries.ts'

const lezen = vereist('portaal.lezen')
const routes = new Hono<AppEnv>()

const SOORT = { bestuur: 'Bestuursvergadering', alv: 'ALV' }

const besprokenTekst = (n: number) =>
  n === 0 ? 'Geen actiepunten besproken' : n === 1 ? '1 actiepunt besproken' : `${n} actiepunten besproken`

export const VergaderingLijst = ({ vergaderingen }: { vergaderingen: VergaderingRij[] }) =>
  vergaderingen.length === 0 ? (
    <p class="leeg">Er zijn nog geen vergaderingen.</p>
  ) : (
    <ul class="lijstvlak">
      {vergaderingen.map((v) => (
        <li class="vergadering">
          <h3>
            <a href={`/vergaderingen/${v.id}`}>{toonDatumLang(v.datum)}</a>{' '}
            {v.type === 'alv' && <span class="badge">ALV</span>}
          </h3>
          <span>{besprokenTekst(v.besproken)}</span>
          <small>{v.aanwezigen ?? 'Aanwezigen onbekend'}</small>
        </li>
      ))}
    </ul>
  )

routes.get('/', lezen, async (c) =>
  pagina(c, 'Vergaderingen', <VergaderingLijst vergaderingen={await alleVergaderingen(c.env.DB)} />),
)

routes.get('/:id{[0-9]+}', lezen, async (c) => {
  const [detail, { nummers }] = await Promise.all([
    vergaderingDetail(c.env.DB, Number(c.req.param('id'))),
    keuzes(c.env.DB),
  ])
  if (!detail) throw new HTTPException(404, { message: 'Deze vergadering bestaat niet.' })
  const { vergadering: v, besproken, vorige, volgende } = detail
  const punten = [...Map.groupBy(besproken, (b) => b.nummer).values()]
  return pagina(
    c,
    `${SOORT[v.type]} ${toonDatumLang(v.datum)}`,
    <>
      <p class="feiten">
        <span>Aanwezig: {v.aanwezigen ?? 'onbekend'}</span>
      </p>
      {v.notities && <Tekst tekst={v.notities} nummers={nummers} />}
      <h2>Actiepunten</h2>
      {punten.length === 0 ? (
        <p class="leeg">Er zijn geen updates aan deze vergadering gekoppeld.</p>
      ) : (
        <div class="notulen">
          {punten.map((updates) => (
            <article>
              <h3>
                <a href={`/actiepunten/${updates[0]!.nummer}`}>{updates[0]!.titel}</a>
              </h3>
              {updates.map((u) => (
                <div class={u.soort === 'tekst' ? undefined : 'systeem'}>
                  <Tekst tekst={u.tekst} nummers={nummers} />
                </div>
              ))}
            </article>
          ))}
        </div>
      )}
      <nav class="bladeren" aria-label="Andere vergaderingen">
        {vorige ? <a href={`/vergaderingen/${vorige.id}`}>Vorige: {toonDatum(vorige.datum)}</a> : <span />}
        {volgende && <a href={`/vergaderingen/${volgende.id}`}>Volgende: {toonDatum(volgende.datum)}</a>}
      </nav>
    </>,
  )
})

export const vergaderingen: Module = {
  pad: '/vergaderingen',
  routes,
  menu: [{ label: 'Vergaderingen', href: '/vergaderingen', recht: 'portaal.lezen' }],
}
