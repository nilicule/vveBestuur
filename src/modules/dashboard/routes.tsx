import { Hono } from 'hono'
import { pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { vereist } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'

const routes = new Hono<AppEnv>()

routes.get('/', vereist('portaal.lezen'), (c) =>
  pagina(
    c,
    `Welkom, ${c.get('gebruiker')!.naam}`,
    <p>Hier komen straks je openstaande taken, de vergaderingen en het zoekveld.</p>,
  ),
)

export const dashboard: Module = {
  pad: '/',
  routes,
  menu: [{ label: 'Dashboard', href: '/', recht: 'portaal.lezen' }],
}
