import { describe, expect, it } from 'vitest'
import app from '../src/index.tsx'
import { ROLLEN, type Rol } from '../src/core/permissies.ts'
import { als, get, vraag } from './helpers.ts'

const iedereen: readonly Rol[] = ROLLEN
const admin: readonly Rol[] = ['admin']
const bestuur: readonly Rol[] = ['admin', 'bestuur']
const PUNT = '/actiepunten/:nummer{[0-9]+}'

/** Elke route achter login, met wie erbij mag. Een nieuwe route hoort hier ook in. */
const MATRIX: Record<string, readonly Rol[]> = {
  'GET /': iedereen,
  'GET /actiepunten': iedereen,
  'GET /actiepunten/nieuw': bestuur,
  'POST /actiepunten/nieuw': bestuur,
  [`GET ${PUNT}`]: iedereen,
  [`GET ${PUNT}/bewerken`]: bestuur,
  [`POST ${PUNT}/bewerken`]: bestuur,
  [`POST ${PUNT}/updates`]: bestuur,
  [`GET ${PUNT}/updates/:id{[0-9]+}/bewerken`]: bestuur,
  [`POST ${PUNT}/updates/:id{[0-9]+}/bewerken`]: bestuur,
  [`POST ${PUNT}/status`]: bestuur,
  [`POST ${PUNT}/eigenaren`]: bestuur,
  'GET /zoeken': iedereen,
  'GET /vergaderingen/:id{[0-9]+}/notulen': iedereen,
  'GET /vergaderingen/:id{[0-9]+}/notulen.md': iedereen,
  'GET /besluiten': iedereen,
  'POST /besluiten': bestuur,
  'GET /besluiten/:id{[0-9]+}/bewerken': bestuur,
  'POST /besluiten/:id{[0-9]+}/bewerken': bestuur,
  'POST /besluiten/:id{[0-9]+}/verwijderen': bestuur,
  'GET /alv': iedereen,
  'POST /alv': bestuur,
  'GET /alv/:id{[0-9]+}/bewerken': bestuur,
  'POST /alv/:id{[0-9]+}/bewerken': bestuur,
  'POST /alv/:id{[0-9]+}/verwijderen': bestuur,
  'POST /alv/:id{[0-9]+}/afhandelen': bestuur,
  'GET /overig': iedereen,
  'POST /overig': bestuur,
  'GET /overig/:id{[0-9]+}': iedereen,
  'GET /overig/:id{[0-9]+}/bewerken': bestuur,
  'POST /overig/:id{[0-9]+}/bewerken': bestuur,
  'POST /overig/:id{[0-9]+}/updates': bestuur,
  'GET /overig/:id{[0-9]+}/updates/:uid{[0-9]+}/bewerken': bestuur,
  'POST /overig/:id{[0-9]+}/updates/:uid{[0-9]+}/bewerken': bestuur,
  'GET /vergaderingen': iedereen,
  'GET /vergaderingen/:id{[0-9]+}': iedereen,
  'GET /vergaderingen/nieuw': bestuur,
  'POST /vergaderingen/nieuw': bestuur,
  'GET /vergaderingen/:id{[0-9]+}/bewerken': bestuur,
  'POST /vergaderingen/:id{[0-9]+}/bewerken': bestuur,
  'POST /vergaderingen/:id{[0-9]+}/verwijderen': bestuur,
  'GET /vergaderingen/:id{[0-9]+}/doorlopen': bestuur,
  'POST /vergaderingen/:id{[0-9]+}/doorlopen/:nummer{[0-9]+}': bestuur,
  'GET /gebruikers': admin,
  'POST /gebruikers/uitnodigen': admin,
  'POST /gebruikers/:id{[0-9]+}/reset': admin,
  'POST /gebruikers/:id{[0-9]+}/rol': admin,
  'POST /gebruikers/:id{[0-9]+}/actief': admin,
  'POST /gebruikers/links/:id{[0-9]+}/intrekken': admin,
}
const OPENBAAR = ['GET /login', 'POST /login', 'POST /logout', 'GET /invite/:token', 'POST /invite/:token']

const splits = (route: string) => {
  const [methode, pad] = route.split(' ') as [string, string]
  return { methode, pad: pad.replace(/:\w+\{[^/]+\}/g, '999') }
}

describe('permissiematrix', () => {
  it('dekt elke geregistreerde route', () => {
    const routes = new Set(
      app.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`),
    )
    expect([...routes].sort()).toEqual([...OPENBAAR, ...Object.keys(MATRIX)].sort())
  })

  for (const rol of ROLLEN)
    it(`klopt voor ${rol}`, async () => {
      const { cookie } = await als(rol)
      for (const [route, toegestaan] of Object.entries(MATRIX)) {
        const { methode, pad } = splits(route)
        const { status } = await vraag(methode, pad, { cookie })
        if (toegestaan.includes(rol)) expect(status, route).not.toBe(403)
        else expect(status, route).toBe(403)
      }
    })

  it('stuurt zonder login alles naar /login, ook onbekende paden', async () => {
    for (const route of [...Object.keys(MATRIX), 'GET /bestaat-niet']) {
      const { methode, pad } = splits(route)
      const res = await vraag(methode, pad)
      expect(res.status, route).toBe(303)
      expect(res.headers.get('Location'), route).toBe('/login')
    }
  })

  it('toont Gebruikers alleen bij een admin in het menu', async () => {
    const a = await als('admin')
    const l = await als('lezer')
    expect(await (await get('/', { cookie: a.cookie })).text()).toContain('href="/gebruikers"')
    expect(await (await get('/', { cookie: l.cookie })).text()).not.toContain('href="/gebruikers"')
  })
})
