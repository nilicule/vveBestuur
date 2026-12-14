import { describe, expect, it } from 'vitest'
import { vandaag } from '../src/core/datum.ts'
import { als, db, get, maakGebruiker, post, tel, type Formulier } from './helpers.ts'

const maak = async (cookie: string, form: Formulier = {}) => {
  const res = await post('/actiepunten/nieuw', { titel: 'Lift', prio: '1', ...form }, { cookie })
  expect(res.status).toBe(303)
  return res.headers.get('Location')!
}
const hernummer = (van: number, naar: number) =>
  db.prepare('UPDATE action_items SET nummer = ? WHERE nummer = ?').bind(naar, van).run()
const tekst = async (res: Response | Promise<Response>) => (await res).text()
const updates = async () =>
  (await db.prepare('SELECT soort, tekst, datum, meeting_id, auteur_id FROM action_item_updates ORDER BY id').all())
    .results
const maakVergadering = async (datum: string) =>
  (await db.prepare('INSERT INTO meetings (datum) VALUES (?) RETURNING id').bind(datum).first<{ id: number }>())!.id

describe('aanmaken en bewerken', () => {
  it('nummert automatisch door vanaf het hoogste nummer en bewaart invoer na een fout', async () => {
    const { cookie } = await als('bestuur')
    expect(await maak(cookie)).toBe('/actiepunten/1')
    await hernummer(1, 38) // zoals na de Word-import
    expect(await maak(cookie)).toBe('/actiepunten/39')
    const res = await post('/actiepunten/nieuw', { titel: 'Mijn titel', prio: '9' }, { cookie })
    expect(await res.text()).toContain('Mijn titel')
  })

  it('weigert ongeldige invoer', async () => {
    const { cookie } = await als('bestuur')
    const gevallen: Formulier[] = [
      { titel: '  ' },
      { titel: 'x'.repeat(201) },
      { prio: '3' },
      { gebruiker: '999' },
    ]
    for (const fout of gevallen) {
      const res = await post('/actiepunten/nieuw', { titel: 'Goed', prio: '1', ...fout }, { cookie })
      expect(res.status, JSON.stringify(fout).slice(0, 40)).toBe(400)
    }
    expect(await tel('action_items')).toBe(0)
  })

  it('legt bij bewerken alleen de gewijzigde velden vast', async () => {
    const { cookie } = await als('bestuur')
    await maak(cookie)
    const res = await post(
      '/actiepunten/1/bewerken',
      { titel: 'Lift B', prio: '1' },
      { cookie },
    )
    expect(res.headers.get('Location')).toBe('/actiepunten/1')
    const regel = await db
      .prepare("SELECT details FROM audit_log WHERE actie = 'bewerkt'")
      .first<{ details: string }>()
    expect(JSON.parse(regel!.details)).toEqual({
      titel: { van: 'Lift', naar: 'Lift B' },
    })
  })
})

describe('updates', () => {
  it('krijgt de datum van de vergadering, ook als die later wijzigt', async () => {
    const { id, cookie } = await als('bestuur')
    await maak(cookie)
    const vergadering = await maakVergadering('2026-06-09')
    await post('/actiepunten/1/updates', { tekst: 'Gebeld', vergadering: String(vergadering) }, { cookie })
    await post('/actiepunten/1/updates', { tekst: 'Los' }, { cookie })
    expect(await updates()).toEqual([
      { soort: 'tekst', tekst: 'Gebeld', datum: '2026-06-09', meeting_id: vergadering, auteur_id: id },
      { soort: 'tekst', tekst: 'Los', datum: vandaag(), meeting_id: null, auteur_id: id },
    ])
    await db.prepare("UPDATE meetings SET datum = '2026-06-16'").run()
    expect(await tekst(get('/actiepunten/1', { cookie }))).toContain('16 jun 2026')
  })

  it('weigert een lege tekst en een onbekende vergadering', async () => {
    const { cookie } = await als('bestuur')
    await maak(cookie)
    expect((await post('/actiepunten/1/updates', { tekst: ' \r\n ' }, { cookie })).status).toBe(400)
    expect(
      (await post('/actiepunten/1/updates', { tekst: 'x', vergadering: '99' }, { cookie })).status,
    ).toBe(400)
    expect(await tel('action_item_updates')).toBe(0)
  })

  it('laat alleen handgeschreven updates van dit punt bewerken', async () => {
    const { id, cookie } = await als('bestuur')
    await maak(cookie, { gebruiker: String(id) }) // update 1: toewijzing
    await post('/actiepunten/1/updates', { tekst: 'Oud' }, { cookie }) // update 2
    await maak(cookie)
    const bewerk = (pad: string) => post(`/actiepunten/${pad}/bewerken`, { tekst: 'Nieuw' }, { cookie })
    expect((await bewerk('1/updates/1')).status).toBe(404)
    expect((await bewerk('2/updates/2')).status).toBe(404)
    expect((await bewerk('1/updates/2')).status).toBe(303)
    expect((await updates()).map((u) => u.tekst)).toEqual(['Toegewezen aan Test bestuur.', 'Nieuw'])
    expect(await tel(`audit_log WHERE details = '{"van":"Oud","naar":"Nieuw"}'`)).toBe(1)
  })
})

describe('status', () => {
  it('sluit af met datum, heropent weer, en zet beide in tijdlijn en audit', async () => {
    const { cookie } = await als('bestuur')
    await maak(cookie)
    const vergadering = await maakVergadering('2026-03-10')
    const punt = () => db.prepare('SELECT status, closed_at FROM action_items').first()
    await post(
      '/actiepunten/1/status',
      { status: 'afgerond', toelichting: 'Factuur betaald', vergadering: String(vergadering) },
      { cookie },
    )
    expect(await punt()).toEqual({ status: 'afgerond', closed_at: '2026-03-10' })
    await post('/actiepunten/1/status', { status: 'open' }, { cookie })
    expect(await punt()).toEqual({ status: 'open', closed_at: null })
    expect((await updates()).map((u) => [u.soort, u.tekst])).toEqual([
      ['status', 'Status gewijzigd van Open naar Afgerond.\nFactuur betaald'],
      ['status', 'Status gewijzigd van Afgerond naar Open.'],
    ])
    expect(await tel("audit_log WHERE actie = 'status_gewijzigd'")).toBe(2)
  })

  it('doet niets bij dezelfde status en weigert een onbekende', async () => {
    const { cookie } = await als('bestuur')
    await maak(cookie)
    expect((await post('/actiepunten/1/status', { status: 'open' }, { cookie })).status).toBe(303)
    expect((await post('/actiepunten/1/status', { status: 'weg' }, { cookie })).status).toBe(400)
    expect(await tel('action_item_updates')).toBe(0)
  })
})

describe('toewijzen', () => {
  it('zet eigenaren, tijdlijnregel en auditregel', async () => {
    const { id, cookie } = await als('bestuur')
    const ander = await maakGebruiker('lezer', 'ander@test.local', 'Ander Lid')
    await maak(cookie, { gebruiker: String(id) })
    const res = await post(
      '/actiepunten/1/eigenaren',
      { gebruiker: [String(ander)], vrij: ' Beheer BV, beheer bv ,, Piet', toelichting: 'Overgenomen' },
      { cookie },
    )
    expect(res.status).toBe(303)
    const eigenaren = await db.prepare('SELECT user_id, naam_vrij FROM action_item_owners ORDER BY id').all()
    expect(eigenaren.results).toEqual([
      { user_id: ander, naam_vrij: null },
      { user_id: null, naam_vrij: 'Beheer BV' },
      { user_id: null, naam_vrij: 'Piet' },
    ])
    expect((await updates()).at(-1)).toMatchObject({
      soort: 'toewijzing',
      tekst: 'Toegewezen aan Ander Lid, Beheer BV, Piet (was: Test bestuur).\nOvergenomen',
      auteur_id: id,
    })
    const audit = await db.prepare("SELECT user_id, entiteit_id, details FROM audit_log WHERE actie = 'toegewezen'").first()
    expect(audit).toEqual({
      user_id: id,
      entiteit_id: 1,
      details: '{"van":"Test bestuur","naar":"Ander Lid, Beheer BV, Piet"}',
    })
  })

  it('maakt zonder wijziging geen toewijzing, maar bewaart wel de toelichting', async () => {
    const { id, cookie } = await als('bestuur')
    await maak(cookie, { gebruiker: String(id), vrij: 'Piet' })
    const zelfde = { gebruiker: String(id), vrij: 'piet' }
    await post('/actiepunten/1/eigenaren', zelfde, { cookie })
    expect(await tel('action_item_updates')).toBe(1)
    await post('/actiepunten/1/eigenaren', { ...zelfde, toelichting: 'Blijft zo' }, { cookie })
    expect((await updates()).at(-1)).toMatchObject({ soort: 'tekst', tekst: 'Blijft zo' })
    expect(await tel("audit_log WHERE actie = 'toegewezen'")).toBe(0)
  })

  it('houdt een gedeactiveerde eigenaar vast, maar laat hem niet nieuw kiezen', async () => {
    const { cookie } = await als('bestuur')
    const weg = await maakGebruiker('bestuur', 'weg@test.local', 'Oud Lid')
    await maak(cookie, { gebruiker: String(weg) })
    await maak(cookie)
    await db.prepare('UPDATE users SET actief = 0 WHERE id = ?').bind(weg).run()
    expect(await tekst(get('/actiepunten/1', { cookie }))).toContain('Oud Lid (gedeactiveerd)')
    const kies = (n: number) =>
      post(`/actiepunten/${n}/eigenaren`, { gebruiker: String(weg), vrij: 'Piet' }, { cookie })
    expect((await kies(1)).status).toBe(303)
    expect((await kies(2)).status).toBe(400)
  })

  it('kan meerdere gebruikers tegelijk aanwijzen, bij aanmaken en bij hertoewijzen', async () => {
    const { id, cookie } = await als('bestuur')
    const b = await maakGebruiker('bestuur', 'b@test.local', 'Lid B')
    const c = await maakGebruiker('bestuur', 'c@test.local', 'Lid C')
    const ids = async () =>
      (await db.prepare('SELECT user_id FROM action_item_owners ORDER BY user_id').all()).results.map(
        (r) => r.user_id,
      )
    await maak(cookie, { gebruiker: [String(id), String(b)] })
    expect(await ids()).toEqual([id, b])
    await post('/actiepunten/1/eigenaren', { gebruiker: [String(b), String(c)] }, { cookie })
    expect(await ids()).toEqual([b, c])
  })

  it('kan iedereen weghalen', async () => {
    const { id, cookie } = await als('bestuur')
    await maak(cookie, { gebruiker: String(id) })
    await post('/actiepunten/1/eigenaren', {}, { cookie })
    expect(await tel('action_item_owners')).toBe(0)
    expect((await updates()).at(-1)!.tekst).toBe('Toegewezen aan niemand (was: Test bestuur).')
  })
})

describe('verwijzingen', () => {
  it('linkt bestaande nummers, laat andere met rust en escapet HTML', async () => {
    const { cookie } = await als('bestuur')
    await maak(cookie)
    await hernummer(1, 14)
    await maak(cookie, { titel: 'Dak "noord"' })
    await hernummer(15, 16)
    const beschrijving =
      'Zie #16, zie punt 14. Samenvoegen met 14. Zie #99. Factuur 16, 16% btw, standpunt 14. <b>vet</b>'
    const pad = await maak(cookie, { beschrijving })
    const html = await tekst(get(pad, { cookie }))
    expect([...html.matchAll(/<a href="\/actiepunten\/(\d+)" title="[^"]*">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]])).toEqual([
      ['16', '#16'],
      ['14', 'punt 14'],
      ['14', 'Samenvoegen met 14'],
    ])
    expect(html).toContain('title="Dak &quot;noord&quot;"')
    expect(html).toContain('&lt;b&gt;vet&lt;/b&gt;')
    expect(html).toContain('standpunt 14')
  })
})

describe('overzicht', () => {
  it('filtert op persoon, vrije naam, niemand, status en prio', async () => {
    const { id, cookie } = await als('bestuur')
    await maak(cookie, { titel: 'Punt-A', gebruiker: String(id), vrij: 'Piet & Co' })
    await maak(cookie, { titel: 'Punt-B', gebruiker: String(id), prio: '2' })
    await maak(cookie, { titel: 'Punt-C' })
    await maak(cookie, { titel: 'Punt-D', gebruiker: String(id) })
    await post('/actiepunten/4/status', { status: 'afgerond' }, { cookie })
    const punten = async (query: string) =>
      [...(await tekst(get(`/actiepunten${query}`, { cookie }))).matchAll(/Punt-[A-D]/g)].map((m) => m[0])
    expect(await punten('')).toEqual(['Punt-A', 'Punt-C', 'Punt-B'])
    expect(await punten(`?eigenaar=${id}`)).toEqual(['Punt-A', 'Punt-B'])
    expect(await punten('?eigenaar=naam:piet+%26+co')).toEqual(['Punt-A'])
    expect(await punten('?eigenaar=geen')).toEqual(['Punt-C'])
    expect(await punten('?status=afgerond')).toEqual(['Punt-D'])
    expect(await punten('?status=alle&prio=2')).toEqual(['Punt-B'])
    expect(await punten('?status=onzin&prio=9&eigenaar=%27')).toEqual(['Punt-A', 'Punt-C', 'Punt-B'])
    const html = await tekst(get('/actiepunten', { cookie }))
    expect(html).toContain('Test bestuur <small>2</small>')
    expect(html).toContain('Niemand <small>1</small>')
  })

  it('toont de update van de laatste vergadering, niet de laatst ingevoerde', async () => {
    const { cookie } = await als('bestuur')
    await maak(cookie)
    for (const [datum, t] of [['2026-05-12', 'Van mei'], ['2026-02-10', 'Van februari']] as const)
      await post('/actiepunten/1/updates', { tekst: t, vergadering: String(await maakVergadering(datum)) }, { cookie })
    const html = await tekst(get('/actiepunten', { cookie }))
    expect(html).toContain('12 mei 2026</time> Van mei')
    expect(html).not.toContain('Van februari')
  })

  it('geeft een lezer geen knoppen of formulieren', async () => {
    const b = await als('bestuur')
    await maak(b.cookie)
    const { cookie } = await als('lezer')
    for (const pad of ['/actiepunten', '/actiepunten/1']) {
      const html = (await tekst(get(pad, { cookie }))).split('<main')[1]!
      expect(html).toContain('Lift')
      expect(html).not.toMatch(/<form|bewerken|Nieuw actiepunt/i)
    }
  })
})

it('vandaag volgt de Nederlandse tijd, niet UTC', () => {
  expect(vandaag(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01')
  expect(vandaag(new Date('2026-12-31T22:30:00Z'))).toBe('2026-12-31')
})
