import { describe, expect, it } from 'vitest'
import { vandaag } from '../src/core/datum.ts'
import { als, db, get, maakGebruiker, post, tel, type Formulier } from './helpers.ts'

const tekst = async (res: Response | Promise<Response>) => (await res).text()
const naar = (res: Response) => res.headers.get('Location')

const start = async (cookie: string, form: Formulier = {}) =>
  post('/vergaderingen/nieuw', { datum: vandaag(), type: 'bestuur', ...form }, { cookie })
const maakPunten = async (cookie: string, ...titels: string[]) => {
  for (const titel of titels) await post('/actiepunten/nieuw', { titel, prio: '2' }, { cookie })
}
/** Wat het formulier in de vergaderingmodus standaard meestuurt. */
const ongewijzigd = { was_status: 'open', status: 'open', was_eigenaren: '' }
const bespreek = (cookie: string, nummer: number, form: Formulier = {}, id = 1) =>
  post(`/vergaderingen/${id}/doorlopen/${nummer}`, { ...ongewijzigd, ...form }, { cookie })

describe('vergadering aanmaken en wijzigen', () => {
  it('legt datum, type en aanwezigen vast en start het doorlopen', async () => {
    const { id, cookie } = await als('bestuur')
    const res = await start(cookie, { type: 'alv', gebruiker: String(id), vrij: 'Beheer BV', notities: 'Zie\r\nagenda' })
    expect(naar(res)).toBe('/vergaderingen/1/doorlopen')
    expect(await db.prepare('SELECT datum, type, notities FROM meetings').first()).toEqual({
      datum: vandaag(),
      type: 'alv',
      notities: 'Zie\nagenda',
    })
    expect(await tel('meeting_attendees')).toBe(2)
    expect(await tel("audit_log WHERE entiteit = 'vergadering' AND entiteit_id = 1")).toBe(1)
  })

  it('vinkt het bestuur alvast aan, lezers niet', async () => {
    const { id, cookie } = await als('bestuur')
    const lezer = await maakGebruiker('lezer')
    const html = await tekst(get('/vergaderingen/nieuw', { cookie }))
    expect(html).toMatch(new RegExp(`name="gebruiker" value="${id}" checked`))
    expect(html).toMatch(new RegExp(`name="gebruiker" value="${lezer}"/>`))
  })

  it('weigert een ongeldige datum of soort, en een tweede op dezelfde dag', async () => {
    const { cookie } = await als('bestuur')
    const gevallen: Formulier[] = [
      { datum: '' },
      { datum: '2026-02-30' },
      { datum: '10-02-2026' },
      { type: 'borrel' },
    ]
    for (const fout of gevallen)
      expect((await start(cookie, fout)).status, JSON.stringify(fout)).toBe(400)
    expect((await start(cookie)).status).toBe(303)
    const tweede = await start(cookie)
    expect(tweede.status).toBe(400)
    expect(await tweede.text()).toContain('href="/vergaderingen/1"')
    expect((await start(cookie, { type: 'alv' })).status).toBe(303)
    expect(await tel('meetings')).toBe(2)
  })

  it('maakt bij dubbel klikken maar een vergadering', async () => {
    const { id, cookie } = await als('bestuur')
    const res = await Promise.all([1, 2, 3].map(() => start(cookie, { gebruiker: String(id) })))
    expect(res.map((r) => r.status).sort()).toEqual([303, 400, 400])
    expect(await tel('meetings')).toBe(1)
    expect(await tel('meeting_attendees')).toBe(1)
  })

  it('houdt het doorlopen bereikbaar, ook naast een ALV of een geplande vergadering', async () => {
    const { cookie } = await als('bestuur')
    await maakPunten(cookie, 'Dak')
    await start(cookie)
    await start(cookie, { type: 'alv' })
    await start(cookie, { datum: '2099-01-01' })
    await start(cookie, { datum: '2020-01-01' })
    for (const id of [1, 2, 3, 4]) {
      const html = await tekst(get(`/vergaderingen/${id}`, { cookie }))
      expect(html).toContain(`href="/vergaderingen/${id}/doorlopen"`)
      expect(html.includes('niet besproken')).toBe(id !== 4)
    }
  })

  it('verschuift bij een nieuwe datum ook updates en afsluitdatums van die vergadering', async () => {
    const { id, cookie } = await als('bestuur')
    await maakPunten(cookie, 'Dak', 'Lift')
    await start(cookie, { datum: '2026-03-10', gebruiker: String(id) })
    await bespreek(cookie, 1, { tekst: 'Klaar', status: 'afgerond' })
    await post('/actiepunten/nieuw?vergadering=1', { titel: 'Nieuw', prio: '2', vrij: 'Piet' }, { cookie })
    await post('/actiepunten/2/status', { status: 'afgerond' }, { cookie }) // los van de vergadering
    const res = await post(
      '/vergaderingen/1/bewerken',
      { datum: '2026-03-17', type: 'bestuur', vrij: 'Piet' },
      { cookie },
    )
    expect(naar(res)).toBe('/vergaderingen/1')
    const punten = await db.prepare('SELECT closed_at FROM action_items ORDER BY nummer').all()
    expect(punten.results.map((p) => p.closed_at)).toEqual(['2026-03-17', vandaag(), null])
    expect(await tel("action_items WHERE nummer = 3 AND created_at = '2026-03-17'")).toBe(1)
    expect(await tel("action_item_updates WHERE meeting_id = 1 AND datum = '2026-03-17'")).toBe(3)
    expect(await db.prepare('SELECT user_id, naam_vrij FROM meeting_attendees').all()).toMatchObject({
      results: [{ user_id: null, naam_vrij: 'Piet' }],
    })
  })

  it('verwijdert alleen een vergadering zonder updates', async () => {
    const { id, cookie } = await als('bestuur')
    await maakPunten(cookie, 'Dak')
    await start(cookie)
    await bespreek(cookie, 1, { tekst: 'Besproken' })
    expect((await post('/vergaderingen/1/verwijderen', {}, { cookie })).status).toBe(409)
    await start(cookie, { type: 'alv', vrij: 'Piet', gebruiker: String(id) })
    expect((await post('/vergaderingen/2/verwijderen', {}, { cookie })).status).toBe(303)
    expect(await tel('meetings')).toBe(1)
    expect(await tel('meeting_attendees')).toBe(0)
    expect(await tel("audit_log WHERE actie = 'verwijderd'")).toBe(1)
  })
})

describe('doorlopen', () => {
  it('gaat van punt naar punt, slaat over en hervat bij wat nog open is', async () => {
    const { cookie } = await als('bestuur')
    await maakPunten(cookie, 'Een', 'Twee', 'Drie')
    await start(cookie)
    const hervat = async () => naar(await get('/vergaderingen/1/doorlopen', { cookie }))
    expect(await hervat()).toBe('/vergaderingen/1/doorlopen?punt=1')
    expect(naar(await bespreek(cookie, 1, { tekst: 'Gedaan' }))).toBe('/vergaderingen/1/doorlopen?punt=2')
    // Leeg opslaan is overslaan: geen update, wel door.
    expect(naar(await bespreek(cookie, 2))).toBe('/vergaderingen/1/doorlopen?punt=3')
    expect(naar(await bespreek(cookie, 3, { tekst: 'Ook gedaan' }))).toBe('/vergaderingen/1')
    expect(await tel('action_item_updates')).toBe(2)
    expect(await hervat()).toBe('/vergaderingen/1/doorlopen?punt=2')
    const detail = await tekst(get('/vergaderingen/1', { cookie }))
    expect(detail).toContain('Nog 1 punt niet besproken')
    await bespreek(cookie, 2, { tekst: 'Toch' })
    expect(await hervat()).toBe('/vergaderingen/1')
  })

  it('verwerkt update, status en eigenaren samen, gekoppeld aan de vergadering', async () => {
    const { id, cookie } = await als('bestuur')
    await maakPunten(cookie, 'Dak')
    await start(cookie, { datum: '2026-03-10' })
    await bespreek(cookie, 1, { tekst: 'Opgeleverd', status: 'afgerond', gebruiker: String(id), vrij: 'Dakdekker' })
    const updates = await db
      .prepare('SELECT soort, tekst, datum, meeting_id FROM action_item_updates ORDER BY id')
      .all()
    const vast = { datum: '2026-03-10', meeting_id: 1 }
    expect(updates.results).toEqual([
      { soort: 'toewijzing', tekst: 'Toegewezen aan Test bestuur, Dakdekker (was: niemand).', ...vast },
      { soort: 'status', tekst: 'Status gewijzigd van Open naar Afgerond.', ...vast },
      { soort: 'tekst', tekst: 'Opgeleverd', ...vast },
    ])
    expect(await db.prepare('SELECT status, closed_at FROM action_items').first()).toEqual({
      status: 'afgerond',
      closed_at: '2026-03-10',
    })
    // Afgerond tijdens deze vergadering: blijft hier zichtbaar, maar niet in een volgende.
    expect(await tekst(get('/vergaderingen/1/doorlopen?punt=1', { cookie }))).toContain('1 van 1 besproken')
    await start(cookie)
    expect(naar(await get('/vergaderingen/2/doorlopen', { cookie }))).toBe('/vergaderingen/2')
  })

  it('draait een wijziging van een ander bestuurslid niet terug', async () => {
    const a = await als('bestuur')
    const b = await maakGebruiker('bestuur', 'b@test.local', 'Lid B')
    await maakPunten(a.cookie, 'Dak')
    await start(a.cookie)
    // A heeft het formulier open staan; intussen wijzigt B status en eigenaar.
    await post('/actiepunten/1/status', { status: 'on_hold' }, { cookie: a.cookie })
    await post('/actiepunten/1/eigenaren', { gebruiker: String(b) }, { cookie: a.cookie })
    await bespreek(a.cookie, 1, { tekst: 'Alleen tekst' })
    expect(await tel("action_items WHERE status = 'on_hold'")).toBe(1)
    expect(await tel('action_item_owners WHERE user_id = ?', b)).toBe(1)
    expect(await tel("action_item_updates WHERE tekst = 'Alleen tekst'")).toBe(1)
  })

  it('bewaart de invoer bij een fout en slaat dan niets op', async () => {
    const { cookie } = await als('bestuur')
    await maakPunten(cookie, 'Dak')
    await start(cookie)
    const res = await bespreek(cookie, 1, { tekst: 'Niet kwijtraken', status: 'on_hold', gebruiker: '999' })
    expect(res.status).toBe(400)
    const html = await res.text()
    expect(html).toContain('Niet kwijtraken')
    expect(html).toMatch(/value="on_hold" selected/)
    expect(await tel('action_item_updates')).toBe(0)
    expect((await bespreek(cookie, 99)).status).toBe(404)
    expect((await bespreek(cookie, 1, {}, 99)).status).toBe(404)
  })

  it('voegt een nieuw actiepunt toe aan de vergadering en gaat daar verder', async () => {
    const { id, cookie } = await als('bestuur')
    await start(cookie, { datum: '2026-03-10' })
    const res = await post(
      '/actiepunten/nieuw?vergadering=1',
      { titel: 'Nieuw punt', prio: '1', gebruiker: String(id) },
      { cookie },
    )
    expect(naar(res)).toBe('/vergaderingen/1/doorlopen?punt=1')
    expect(await tel("action_items WHERE created_at = '2026-03-10'")).toBe(1)
    expect(await tel("action_item_updates WHERE meeting_id = 1 AND soort = 'toewijzing'")).toBe(1)
    expect((await get('/actiepunten/nieuw?vergadering=99', { cookie })).status).toBe(400)
  })

  it('keert na het bewerken van een update terug naar de modus, maar nooit naar elders', async () => {
    const { cookie } = await als('bestuur')
    await maakPunten(cookie, 'Dak')
    await start(cookie)
    await bespreek(cookie, 1, { tekst: 'Tiepfout' })
    const bewerk = async (terug: string) =>
      naar(await post('/actiepunten/1/updates/1/bewerken', { tekst: 'Typefout', terug }, { cookie }))
    expect(await bewerk('/vergaderingen/1/doorlopen?punt=1')).toBe('/vergaderingen/1/doorlopen?punt=1')
    for (const fout of ['//kwaad.example', '/vergaderingen/1/doorlopen?punt=1//x', 'https://x.nl'])
      expect(await bewerk(fout)).toBe('/actiepunten/1')
  })
})
