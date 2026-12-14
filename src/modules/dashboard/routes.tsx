import { Hono } from 'hono'
import { pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { mag, vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import { actieveGebruikers, eigenarenPerPunt, lijst, type LijstRij } from '../actiepunten/queries.ts'
import { haalRitmes, RamenUitleg } from '../actiepunten/ritme.tsx'
import { SnelleActies, TaakRij } from '../actiepunten/views.tsx'
import { alleVergaderingen } from '../vergaderingen/queries.ts'
import { VergaderingLijst } from '../vergaderingen/views.tsx'
import { ZoekVeld } from '../zoeken/views.tsx'

const routes = new Hono<AppEnv>()

const laatsteActiviteit = (p: LijstRij) => p.laatste_datum ?? p.created_at

/** Prio eerst, daarbinnen wat het langst geen update kreeg. */
const opUrgentie = (a: LijstRij, b: LijstRij) =>
  a.prio - b.prio || laatsteActiviteit(a).localeCompare(laatsteActiviteit(b))

routes.get('/', vereist('portaal.lezen'), async (c) => {
  const db = c.env.DB
  const ik = c.get('gebruiker')!
  const [{ punten }, ritmeVan, eigenaren, gebruikers, vergaderingen] = await Promise.all([
    lijst(db, { eigenaar: String(ik.id), status: 'lopend', prio: null }),
    haalRitmes(db),
    eigenarenPerPunt(db, ik.id),
    actieveGebruikers(db),
    alleVergaderingen(db, 6),
  ])
  const magBijwerken = mag(ik.rol, 'actiepunten.schrijven') && mag(ik.rol, 'actiepunten.toewijzen')
  return pagina(
    c,
    'Mijn openstaande taken',
    <>
    <form action="/zoeken" role="search" class="zoekbalk">
      <ZoekVeld />
    </form>
    <div class="dashboard">
      <section aria-label="Taken">
        {punten.length === 0 ? (
          <p class="leeg">
            Er staat niets op jouw naam. Bekijk <a href="/actiepunten">alle open taken</a>.
          </p>
        ) : (
          <>
            <ul class="lijstvlak">
              {punten.sort(opUrgentie).map((p) => (
                <TaakRij punt={p} ritme={ritmeVan(p)}>
                  {magBijwerken && (
                    <SnelleActies
                      punt={p}
                      eigenaren={eigenaren.get(p.id) ?? []}
                      gebruikers={gebruikers}
                      terug="/"
                    />
                  )}
                </TaakRij>
              ))}
            </ul>
            <RamenUitleg />
          </>
        )}
      </section>
      <section class="smal">
        <div class="kopregel">
          <h2>Vergaderingen</h2>
          <a href="/vergaderingen">Alle</a>
        </div>
        {mag(ik.rol, 'vergaderingen.schrijven') && (
          <p>
            <a class="knop" href="/vergaderingen/nieuw">
              Nieuwe vergadering
            </a>
          </p>
        )}
        <VergaderingLijst vergaderingen={vergaderingen} />
      </section>
    </div>
    </>,
  )
})

export const dashboard: Module = {
  pad: '/',
  routes,
  menu: [{ label: 'Mijn taken', href: '/', recht: 'portaal.lezen' }],
}
