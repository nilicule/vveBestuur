import { Hono } from 'hono'
import { isDatum } from '../../core/datum.ts'
import { pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import { isStatus } from '../actiepunten/queries.ts'
import * as q from './queries.ts'
import { Resultaten, ZoekFormulier } from './views.tsx'

const routes = new Hono<AppEnv>()

routes.get('/', vereist('portaal.lezen'), async (c) => {
  const db = c.env.DB
  const { q: invoer = '', van = '', tot = '', eigenaar = '', status, prio, type } = c.req.query()
  const filter: q.ZoekFilter = {
    van: isDatum(van) ? van : '',
    tot: isDatum(tot) ? tot : '',
    eigenaar: /^(\d{1,9}|geen|naam:.{1,100})$/.test(eigenaar) ? eigenaar : '',
    status: isStatus(status) ? status : '',
    prio: prio === '1' ? 1 : prio === '2' ? 2 : null,
    type: type === 'bestuur' || type === 'alv' ? type : '',
  }
  const { termen, teKort } = q.leesTermen(invoer)
  const gefilterd = Object.values(filter).some(Boolean)
  const [eigenaren, resultaat] = await Promise.all([
    q.eigenaarKeuzes(db),
    termen.length ? q.zoekTekst(db, termen, filter) : null,
  ])
  return pagina(
    c,
    'Zoeken',
    <>
      <ZoekFormulier q={invoer} filter={filter} eigenaren={eigenaren} />
      {teKort.length > 0 && (
        <p class="leeg">
          {resultaat
            ? `Overgeslagen, want korter dan 3 tekens: ${teKort.join(', ')}.`
            : 'Typ een woord van minstens 3 tekens.'}
        </p>
      )}
      {!resultaat && teKort.length === 0 && gefilterd && (
        <p class="leeg">
          Vul ook een zoekwoord in. Alleen filteren kan bij <a href="/actiepunten">Actiepunten</a>.
        </p>
      )}
      {resultaat && <Resultaten {...resultaat} />}
    </>,
  )
})

export const zoeken: Module = {
  pad: '/zoeken',
  routes,
  menu: [{ label: 'Zoeken', href: '/zoeken', recht: 'portaal.lezen' }],
}
