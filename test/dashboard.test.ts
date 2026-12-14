import { describe, expect, it } from 'vitest'
import { vandaag } from '../src/core/datum.ts'
import { berekenRitme } from '../src/modules/actiepunten/ritme.tsx'
import { als, db, get, maakGebruiker, post, tel } from './helpers.ts'

const tekst = async (res: Response | Promise<Response>) => (await res).text()
const vergadering = async (datum: string, type = 'bestuur') =>
  (await db
    .prepare('INSERT INTO meetings (datum, type) VALUES (?, ?) RETURNING id')
    .bind(datum, type)
    .first<{ id: number }>())!.id

type Punt = { titel: string; prio?: number; status?: string; sinds?: string; eigenaar?: number }
async function punt({ titel, prio = 2, status = 'open', sinds = '2026-01-01', eigenaar }: Punt) {
  const { id } = (await db
    .prepare(
      `INSERT INTO action_items (nummer, titel, prio, status, created_at, closed_at)
       SELECT COALESCE(MAX(nummer), 0) + 1, ?1, ?2, ?3, ?4, CASE WHEN ?3 = 'afgerond' THEN ?4 END
       FROM action_items RETURNING id`,
    )
    .bind(titel, prio, status, sinds)
    .first<{ id: number }>())!
  if (eigenaar)
    await db.prepare('INSERT INTO action_item_owners (action_item_id, user_id) VALUES (?, ?)').bind(id, eigenaar).run()
  return id
}
const update = (puntId: number, datum: string, meetingId: number | null = null, soort = 'tekst') =>
  db
    .prepare(
      'INSERT INTO action_item_updates (action_item_id, datum, meeting_id, tekst, soort) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(puntId, datum, meetingId, `Update ${datum}`, soort)
    .run()

describe('ritme', () => {
  const vergaderingen = ['2026-04-10', '2026-03-10', '2026-02-10', '2026-01-10']
  let nu = '2026-12-01'
  const ritme = (created_at: string, ...updates: string[]) => {
    const r = berekenRitme(vergaderingen, { created_at, updates }, nu)
    return `${r.ramen.map((x) => ({ aan: '#', uit: '.', nvt: '_', vandaag: '?' })[x.stand]).join('')} ${r.stil}`
  }
  it('telt vergaderingen na de laatste update of het ontstaan', () => {
    expect(ritme('2025-01-01')).toBe('.... 4')
    expect(ritme('2025-01-01', '2026-02-10')).toBe('.#.. 2')
    expect(ritme('2025-01-01', '2026-04-10')).toBe('...# 0')
    // Tussen twee vergaderingen telt mee voor de vergadering ervoor.
    expect(ritme('2025-01-01', '2026-03-20')).toBe('..#. 1')
    expect(ritme('2025-01-01', '2026-05-01')).toBe('...# 0')
    // Ontstaan tijdens de vergadering van februari.
    expect(ritme('2026-02-10')).toBe('__.. 2')
    expect(ritme('2026-05-01')).toBe('____ 0')
  })
  it('telt een vergadering van vandaag pas mee als er een update is, of vanaf morgen', () => {
    nu = '2026-04-10'
    expect(ritme('2025-01-01', '2026-01-10')).toBe('#..? 2')
    expect(ritme('2025-01-01', '2026-01-10', '2026-04-10')).toBe('#..# 0')
    nu = '2026-04-11'
    expect(ritme('2025-01-01', '2026-01-10')).toBe('#... 3')
  })
  it('kan tegen nul vergaderingen', () => {
    expect(berekenRitme([], { created_at: '2026-01-01', updates: [] })).toEqual({ ramen: [], stil: 0 })
  })
})

describe('mijn taken', () => {
  it('toont alleen eigen lopende taken: prio eerst, dan langst stil', async () => {
    const { id, cookie } = await als('bestuur')
    const ander = await maakGebruiker('bestuur', 'ander@test.local')
    const recent = await punt({ titel: 'Taak-recent', eigenaar: id })
    const oud = await punt({ titel: 'Taak-oud', eigenaar: id })
    await punt({ titel: 'Taak-prio', prio: 1, eigenaar: id })
    await punt({ titel: 'Taak-klaar', status: 'afgerond', eigenaar: id })
    await punt({ titel: 'Taak-ander', eigenaar: ander })
    await update(recent, '2026-06-01')
    await update(oud, '2026-02-01')
    const html = await tekst(get('/', { cookie }))
    expect([...html.matchAll(/">(Taak-\w+)<\/a>/g)].map((m) => m[1])).toEqual([
      'Taak-prio',
      'Taak-oud',
      'Taak-recent',
    ])
  })

  it('geeft een badge vanaf twee stille bestuursvergaderingen', async () => {
    const { id, cookie } = await als('bestuur')
    const p = await punt({ titel: 'Dak', eigenaar: id })
    await vergadering('2026-02-10')
    await vergadering('2026-03-10', 'alv')
    await vergadering('2999-01-01')
    expect(await tekst(get('/', { cookie }))).not.toContain('vergaderingen stil<')
    await vergadering('2026-04-10')
    // Een toewijzing of statuswijziging is geen inhoudelijke update.
    await update(p, '2026-04-10', null, 'toewijzing')
    expect(await tekst(get('/', { cookie }))).toContain('Ligt 2 vergaderingen stil<')
    await db.prepare("UPDATE action_items SET status = 'on_hold'").run()
    expect(await tekst(get('/', { cookie }))).not.toContain('vergaderingen stil<')
  })

  it('snelle acties keren terug naar het dashboard, maar nooit naar een ander adres', async () => {
    const { id, cookie } = await als('bestuur')
    await punt({ titel: 'Dak', eigenaar: id })
    const naar = async (pad: string, form: Record<string, string>) =>
      (await post(`/actiepunten/1/${pad}`, form, { cookie })).headers.get('Location')
    expect(await naar('updates', { tekst: 'x', terug: '/' })).toBe('/')
    expect(await naar('status', { status: 'on_hold', terug: '/' })).toBe('/')
    expect(await naar('eigenaren', { vrij: 'Piet', terug: '/' })).toBe('/')
    for (const terug of ['https://kwaad.example', '//kwaad.example', ''])
      expect(await naar('updates', { tekst: 'x', terug })).toBe('/actiepunten/1')
  })

  it('toont een lezer geen snelle acties', async () => {
    const { id, cookie } = await als('lezer')
    await punt({ titel: 'Dak', eigenaar: id })
    const html = (await tekst(get('/', { cookie }))).split('<main')[1]!
    expect(html).toContain('Dak')
    expect(html).not.toContain('method="post"')
    // Tegenproef: een bestuurslid krijgt die formulieren wel.
    const b = await als('bestuur')
    await punt({ titel: 'Lift', eigenaar: b.id })
    expect((await tekst(get('/', { cookie: b.cookie }))).split('<main')[1]).toContain('method="post"')
  })
})

describe('vergaderingen', () => {
  it('toont aanwezigen en telt elk besproken actiepunt een keer, nieuwste eerst', async () => {
    const { id, cookie } = await als('lezer')
    const maart = await vergadering('2026-03-10')
    await vergadering('2026-04-10')
    await db
      .prepare("INSERT INTO meeting_attendees (meeting_id, user_id, naam_vrij) VALUES (?1, ?2, NULL), (?1, NULL, 'Beheer BV')")
      .bind(maart, id)
      .run()
    const a = await punt({ titel: 'Dak' })
    const b = await punt({ titel: 'Lift' })
    for (const p of [a, a, b]) await update(p, '2026-03-10', maart)
    const html = await tekst(get('/vergaderingen', { cookie }))
    expect(html).toContain('2 actiepunten besproken')
    expect(html).toContain('Test lezer, Beheer BV')
    expect(html.indexOf('10 april 2026')).toBeLessThan(html.indexOf('10 maart 2026'))
  })

  it('toont op de detailpagina alleen wat toen is besproken, met bladeren', async () => {
    const { cookie } = await als('lezer')
    const ids = []
    // Twee op dezelfde dag: bladeren mag er geen overslaan.
    for (const [d, type] of [['2026-02-10'], ['2026-03-10'], ['2026-03-10', 'alv'], ['2026-04-10']] as const)
      ids.push(await vergadering(d, type))
    const p = await punt({ titel: 'Dak' })
    await update(p, '2026-03-10', ids[1])
    await update(p, '2026-04-10', ids[3])
    const html = await tekst(get(`/vergaderingen/${ids[1]}`, { cookie }))
    expect(html).toContain('Update 2026-03-10')
    expect(html).not.toContain('Update 2026-04-10')
    expect(html).toMatch(new RegExp(`/vergaderingen/${ids[0]}">Vorige`))
    expect(html).toMatch(new RegExp(`/vergaderingen/${ids[2]}">Volgende`))
    expect((await get('/vergaderingen/999', { cookie })).status).toBe(404)
    expect(await tekst(get('/actiepunten/1', { cookie }))).toContain(`href="/vergaderingen/${ids[1]}"`)
  })
})

describe('thema', () => {
  it('komt uit de cookie en negeert onbekende waarden', async () => {
    const { cookie } = await als('lezer')
    const thema = async (extra: string) =>
      (await tekst(get('/', { cookie: cookie + extra }))).match(/data-thema="([^"]*)"/)![1]
    expect(await thema('')).toBe('systeem')
    expect(await thema('; thema=donker')).toBe('donker')
    expect(await thema('; thema=%22%3E%3Cscript%3E')).toBe('systeem')
    expect(await thema('; thema=toString')).toBe('systeem')
    // De server vernieuwt de keuze, want Safari kapt JavaScript-cookies na 7 dagen af.
    const gezet = (await get('/', { cookie: `${cookie}; thema=donker` })).headers.get('Set-Cookie')
    expect(gezet).toContain('thema=donker; Max-Age=31536000')
    expect((await get('/', { cookie })).headers.get('Set-Cookie')).toBeNull()
  })
})

it('het dashboard blijft ruim onder de D1-limiet van 50 queries', async () => {
  const { id, cookie } = await als('bestuur')
  for (let i = 0; i < 60; i++) await punt({ titel: `T${i}`, eigenaar: id })
  let aantal = 0
  const teller = new Proxy(db, {
    get(doel, naam) {
      if (naam === 'prepare') aantal++
      const w = Reflect.get(doel, naam)
      return typeof w === 'function' ? w.bind(doel) : w
    },
  })
  expect((await get('/', { cookie, env: { DB: teller } })).status).toBe(200)
  expect(aantal).toBeGreaterThan(0)
  expect(aantal).toBeLessThan(15)
  expect(await tel('action_items')).toBe(60)
  expect(vandaag()).toMatch(/^\d{4}-\d\d-\d\d$/)
})
