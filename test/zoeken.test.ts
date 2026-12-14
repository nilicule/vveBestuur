import { applyD1Migrations, reset, type D1Migration } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { fragment, leesTermen } from '../src/modules/zoeken/queries.ts'
import { als, db, get, post, tel } from './helpers.ts'

const sql = (tekst: string, ...w: unknown[]) => db.prepare(tekst).bind(...w).run()
const punt = (nummer: number, titel: string, x: { beschrijving?: string; prio?: number; op?: string } = {}) =>
  sql(
    'INSERT INTO action_items (id, nummer, titel, beschrijving, prio, created_at) VALUES (?1, ?1, ?2, ?3, ?4, ?5)',
    nummer, titel, x.beschrijving ?? '', x.prio ?? 2, x.op ?? '2025-01-01',
  )
const update = (puntId: number, tekst: string, datum = '2026-01-10', vergadering: number | null = null) =>
  sql(
    'INSERT INTO action_item_updates (action_item_id, tekst, datum, meeting_id) VALUES (?, ?, ?, ?)',
    puntId, tekst, datum, vergadering,
  )
const vergadering = (id: number, datum: string, type = 'bestuur', notities = '') =>
  sql('INSERT INTO meetings (id, datum, type, notities) VALUES (?, ?, ?, ?)', id, datum, type, notities)

const pagina = async (cookie: string, zoek: Record<string, string>) => {
  const res = await get(`/zoeken?${new URLSearchParams(zoek)}`, { cookie })
  expect(res.status, JSON.stringify(zoek)).toBe(200)
  return res.text()
}
/** Gevonden actiepunten (nummers) en vergaderingen (v + id), in volgorde. */
const vind = async (cookie: string, q: string, filter: Record<string, string> = {}) =>
  [...(await pagina(cookie, { q, ...filter })).matchAll(/<h3><a href="\/(actiepunten|vergaderingen)\/(\d+)"/g)]
    .map((m) => (m[1] === 'actiepunten' ? m[2] : `v${m[2]}`))
    .join(' ')

describe('zoekindex', () => {
  it('vindt een update, ook nadat die via het portaal is gewijzigd', async () => {
    const { cookie } = await als('bestuur')
    await punt(1, 'Dak')
    await post('/actiepunten/1/updates', { tekst: 'Offerte aangevraagd' }, { cookie })
    expect(await vind(cookie, 'offerte')).toBe('1')
    await post('/actiepunten/1/updates/1/bewerken', { tekst: 'Factuur betaald' }, { cookie })
    expect(await vind(cookie, 'offerte')).toBe('')
    expect(await vind(cookie, 'factuur')).toBe('1')
  })

  it('volgt titel, beschrijving en notities bij wijzigen en verwijderen', async () => {
    const { cookie } = await als('bestuur')
    await punt(1, 'Meterkast', { beschrijving: 'Begane grond' })
    await vergadering(1, '2026-01-10', 'bestuur', 'Sleutels geteld')
    await post('/actiepunten/1/bewerken', { titel: 'Zekeringen', beschrijving: 'Kelder', prio: '2' }, { cookie })
    expect([await vind(cookie, 'meterkast'), await vind(cookie, 'zekering'), await vind(cookie, 'kelder')]).toEqual(['', '1', '1'])
    await post('/vergaderingen/1/bewerken', { datum: '2026-01-10', type: 'bestuur', notities: 'Fietsen' }, { cookie })
    expect([await vind(cookie, 'sleutels'), await vind(cookie, 'fietsen')]).toEqual(['', 'v1'])
    await post('/vergaderingen/1/verwijderen', {}, { cookie })
    await update(1, 'Weesupdate')
    await sql('DELETE FROM action_items')
    expect(await tel('search_index')).toBe(0)
  })

  it('neemt gegevens mee die er al waren voor de migratie', async () => {
    const { TEST_MIGRATIONS: alle } = env as unknown as { TEST_MIGRATIONS: D1Migration[] }
    const grens = alle.findIndex((m) => m.name.includes('zoeken'))
    await reset()
    await applyD1Migrations(db, alle.slice(0, grens))
    await punt(7, 'Liftonderhoud')
    await update(7, 'Contract getekend')
    await vergadering(3, '2026-01-10', 'alv', 'Begroting')
    await applyD1Migrations(db, alle)
    const { cookie } = await als('lezer')
    expect([await vind(cookie, 'lifton'), await vind(cookie, 'contract'), await vind(cookie, 'begroting')]).toEqual(['7', '7', 'v3'])
  })
})

describe('zoeken', () => {
  it('vindt delen van woorden, zonder op hoofdletters of accenten te letten', async () => {
    const { cookie } = await als('lezer')
    await punt(1, 'Liftonderhoud')
    await punt(2, 'Financiële reserve')
    expect(await vind(cookie, 'ONDERHOUD')).toBe('1')
    expect(await vind(cookie, 'financiele')).toBe('2')
    expect(await vind(cookie, 'financiële')).toBe('2')
  })

  it('eist alle woorden, verspreid over een actiepunt, en kent exacte groepen', async () => {
    const { cookie } = await als('lezer')
    await punt(1, 'Liftonderhoud')
    await update(1, 'Nieuwe offerte binnen')
    await punt(2, 'Dak')
    await update(2, 'Offerte: nieuwe ronde')
    expect(await vind(cookie, 'lift offerte')).toBe('1')
    expect((await vind(cookie, 'nieuwe offerte')).split(' ').sort()).toEqual(['1', '2'])
    expect(await vind(cookie, '"nieuwe offerte"')).toBe('1')
    expect(await vind(cookie, 'lift dak')).toBe('')
  })

  it('kan tegen elke invoer', async () => {
    const { cookie } = await als('lezer')
    await punt(1, 'Kosten 50% (dak) AND lift')
    for (const q of ['"', '"""', 'dak" OR "x', 'titel:dak', 'dak*', 'NEAR(dak lift)', '^dak', "'; DROP", '-lift', '\u0000dak', '\u0002\u0003abc', '😀😀😀', 'x'.repeat(5000), '   '])
      await pagina(cookie, { q })
    expect(await vind(cookie, '50%')).toBe('1')
    expect(await vind(cookie, '(dak)')).toBe('1')
    for (const f of [{ van: 'x' }, { tot: '2026-99-99' }, { eigenaar: "1' OR 1" }, { status: 'x' }, { prio: '9' }, { type: 'x' }])
      expect(await vind(cookie, 'kosten', f as unknown as Record<string, string>)).toBe('1')
  })

  it('meldt te korte woorden', async () => {
    const { cookie } = await als('lezer')
    await punt(1, 'Dak')
    expect(await pagina(cookie, { q: 'ab' })).toContain('minstens 3 tekens')
    expect(await pagina(cookie, { q: 'dak op' })).toContain('korter dan 3 tekens: op.')
    expect(await vind(cookie, 'dak op')).toBe('1')
    expect(await pagina(cookie, { q: '', type: 'alv' })).toContain('Vul ook een zoekwoord in')
    expect(await pagina(cookie, {})).not.toContain('Vul ook een zoekwoord in')
  })

  it('markeert treffers veilig en linkt naar de update', async () => {
    const { cookie } = await als('lezer')
    await punt(1, '<b>Lift</b> & dak')
    await update(1, 'De <script>alert(1)</script> lift')
    const html = await pagina(cookie, { q: 'lift' })
    expect(html).toContain('&lt;b&gt;<mark>Lift</mark>&lt;/b&gt; &amp; dak')
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('href="/actiepunten/1#update-1"')
    expect(await (await get('/actiepunten/1', { cookie })).text()).toContain('id="update-1"')
    expect(await pagina(cookie, { q: '"><img src=x>' })).not.toContain('<img src=x')
  })

  it('filtert op eigenaar, status en prio, en laat dan vergaderingen weg', async () => {
    const { id, cookie } = await als('lezer')
    await punt(1, 'Lift een', { prio: 1 })
    await punt(2, 'Lift twee')
    await punt(3, 'Lift drie')
    await sql("UPDATE action_items SET status = 'afgerond', closed_at = '2026-01-01' WHERE id = 3")
    await sql('INSERT INTO action_item_owners (action_item_id, user_id) VALUES (1, ?)', id)
    await sql("INSERT INTO action_item_owners (action_item_id, naam_vrij) VALUES (2, 'Beheer BV')")
    await vergadering(1, '2026-01-10', 'bestuur', 'Lift besproken')
    const f = async (filter: Record<string, string>) => vind(cookie, 'lift', filter)
    expect((await f({})).split(' ').sort()).toEqual(['1', '2', '3', 'v1'])
    expect(await f({ eigenaar: String(id) })).toBe('1')
    expect(await f({ eigenaar: 'naam:beheer bv' })).toBe('2')
    expect(await f({ eigenaar: 'geen' })).toBe('3')
    expect(await f({ status: 'afgerond' })).toBe('3')
    expect(await f({ prio: '1' })).toBe('1')
    expect(await f({ prio: '1', status: 'afgerond' })).toBe('')
  })

  it('filtert op periode en soort vergadering, met de datum van de vergadering', async () => {
    const { cookie } = await als('lezer')
    await vergadering(1, '2026-03-10', 'alv', 'Kozijnen op de agenda')
    await vergadering(2, '2026-06-10')
    await punt(1, 'Schilderwerk')
    await update(1, 'Kozijnen rot', '2020-01-01', 1) // telt als 10 maart
    await punt(2, 'Kozijnen', { op: '2024-01-01' })
    await update(2, 'Gemeten', '2026-06-10', 2)
    const f = async (filter: Record<string, string>) => vind(cookie, 'kozijnen', filter)
    expect(await f({ van: '2026-03-10', tot: '2026-03-10' })).toBe('1 v1')
    expect(await f({ van: '2026-06-01' })).toBe('2') // treffer in de titel, activiteit in juni
    expect(await f({ tot: '2024-12-31' })).toBe('2') // toen ontstaan
    expect(await f({ type: 'alv' })).toBe('1 v1')
    expect(await f({ type: 'bestuur' })).toBe('2')
  })

  it('toont hoogstens drie updates per punt en meldt als er te veel is', async () => {
    const { cookie } = await als('lezer')
    await punt(1, 'Dak')
    for (let i = 1; i <= 5; i++) await update(1, `Lekkage ${i}`, `2026-01-0${i}`)
    const html = await pagina(cookie, { q: 'lekkage' })
    expect(html.match(/#update-\d/g)).toEqual(['#update-5', '#update-4', '#update-3'])
    expect(html).toContain('Nog 2 updates')
    expect(html).not.toContain('meer treffers')
    await db.batch(Array.from({ length: 200 }, () => db.prepare("INSERT INTO action_item_updates (action_item_id, tekst, datum) VALUES (1, 'Lekkage', '2026-02-01')")))
    expect(await pagina(cookie, { q: 'lekkage' })).toContain('meer treffers')
  })
})

describe('hulpfuncties', () => {
  it('splitst zoektermen', () => {
    expect(leesTermen('  lift, "nieuwe offerte" lift op')).toEqual({ termen: ['lift', 'nieuwe offerte'], teKort: ['op'] })
    expect(leesTermen('aaa bbb ccc ddd eee fff ggg').termen).toHaveLength(6)
  })

  it('kort lange tekst in rond de eerste treffer', () => {
    const delen = fragment(`${'woord '.repeat(100)}\u0002lift\u0003${' einde'.repeat(100)}`)
    const tekst = delen.map((d) => d.tekst).join('')
    expect(delen.filter((d) => d.raak)).toEqual([{ tekst: 'lift', raak: true }])
    expect(tekst).toMatch(/^…woord .* einde…$/)
    expect(tekst.length).toBeLessThan(270)
    expect(fragment('kort \u0002lift\u0003')).toHaveLength(2)
  })
})
