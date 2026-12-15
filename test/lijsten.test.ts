import { describe, expect, it } from 'vitest'
import { vandaag } from '../src/core/datum.ts'
import { als, db, get, post, tel } from './helpers.ts'

const naar = (res: Response) => res.headers.get('Location')
const tekst = async (res: Response | Promise<Response>) => (await res).text()
const sql = (q: string, ...w: unknown[]) => db.prepare(q).bind(...w).run()
const vergadering = (id: number, datum: string, type = 'bestuur') =>
  sql('INSERT INTO meetings (id, datum, type) VALUES (?, ?, ?)', id, datum, type)
const punt = (nummer: number, titel: string, created_at: string, closed_at: string | null = null) =>
  sql(
    'INSERT INTO action_items (id, nummer, titel, status, created_at, closed_at) VALUES (?1, ?1, ?2, ?3, ?4, ?5)',
    nummer, titel, closed_at ? 'afgerond' : 'open', created_at, closed_at,
  )
const zoek = async (cookie: string, q: string) => tekst(get(`/zoeken?q=${encodeURIComponent(q)}`, { cookie }))

describe('besluiten', () => {
  it('legt vast, bewerkt en verwijdert, met audit en zoekindex', async () => {
    const { cookie } = await als('bestuur')
    await vergadering(1, '2026-03-10')
    let res = await post('/besluiten', { tekst: 'Dak\r\nvervangen', vergadering: '1', terug: '/vergaderingen/1#besluiten' }, { cookie })
    expect(naar(res)).toBe('/vergaderingen/1#besluiten')
    expect(await db.prepare('SELECT datum, besluit, meeting_id FROM decisions').first()).toEqual({
      datum: '2026-03-10', besluit: 'Dak\nvervangen', meeting_id: 1,
    })
    expect(await zoek(cookie, 'vervangen')).toContain('<mark>vervangen</mark>')

    res = await post('/besluiten/1/bewerken', { tekst: 'Dak herstellen', vergadering: '' }, { cookie })
    expect(naar(res)).toBe('/besluiten')
    // Geen vergadering meer: de datum blijft gelijk.
    expect(await db.prepare('SELECT datum, meeting_id FROM decisions').first()).toEqual({ datum: '2026-03-10', meeting_id: null })
    expect(await zoek(cookie, 'vervangen')).toContain('Niets gevonden')
    expect(await zoek(cookie, 'herstellen')).toContain('<mark>herstellen</mark>')

    await post('/besluiten/1/verwijderen', {}, { cookie })
    expect(await tel('decisions')).toBe(0)
    expect(await tel('search_index')).toBe(1) // alleen de vergadering
    expect(await tel("audit_log WHERE entiteit = 'besluit'")).toBe(3)
  })

  it('weigert lege of te lange tekst en een onbekende vergadering, en negeert een vreemde terug', async () => {
    const { cookie } = await als('bestuur')
    const leeg = await post('/besluiten', { tekst: '  ' }, { cookie })
    expect(leeg.status).toBe(400)
    expect((await post('/besluiten', { tekst: 'x'.repeat(10_001) }, { cookie })).status).toBe(400)
    expect((await post('/besluiten', { tekst: 'Ok', vergadering: '99' }, { cookie })).status).toBe(400)
    expect(await tel('decisions')).toBe(0)
    expect(naar(await post('/besluiten', { tekst: 'Ok', terug: '//kwaad.example' }, { cookie }))).toBe('/besluiten')
    expect(await db.prepare('SELECT datum FROM decisions').first()).toEqual({ datum: vandaag() })
    expect((await get('/besluiten/99/bewerken', { cookie })).status).toBe(404)
  })
})

describe('ALV-punten', () => {
  it('handelt af en zet weer open', async () => {
    const { cookie } = await als('bestuur')
    await post('/alv', { tekst: 'Begroting' }, { cookie })
    expect(await tekst(get('/alv', { cookie }))).toMatch(/Nog meenemen<\/h2><ul[^>]*>.*Begroting.*<h2>Afgehandeld/s)
    const res = await post('/alv/1/afhandelen', { terug: '/vergaderingen/3#alv' }, { cookie })
    expect(naar(res)).toBe('/vergaderingen/3#alv')
    expect(await db.prepare('SELECT afgehandeld FROM alv_items').first()).toEqual({ afgehandeld: vandaag() })
    expect(await tekst(get('/alv', { cookie }))).toMatch(/<h2>Afgehandeld<\/h2><ul.*Begroting.*Weer openzetten/s)
    await post('/alv/1/afhandelen', {}, { cookie })
    expect(await db.prepare('SELECT afgehandeld FROM alv_items').first()).toEqual({ afgehandeld: null })
  })
})

describe('overige punten', () => {
  it('maakt een punt met eerste update, voegt toe en bewerkt', async () => {
    const { cookie } = await als('bestuur')
    await vergadering(1, '2026-03-10')
    const res = await post(
      '/overig',
      { punt: 'Duiven', ingebracht_door: 'Nummer 12', tekst: 'Pinnen bekijken', vergadering: '1' },
      { cookie },
    )
    expect(naar(res)).toBe('/overig/1')
    expect(await db.prepare('SELECT datum, meeting_id FROM other_topic_updates').first()).toEqual({ datum: '2026-03-10', meeting_id: 1 })
    await post('/overig/1/updates', { tekst: 'Pinnen geplaatst' }, { cookie })
    await post('/overig/1/updates/1/bewerken', { tekst: 'Netten bekijken' }, { cookie })
    await post('/overig/1/bewerken', { punt: 'Meeuwen', ingebracht_door: '', vergadering: '1' }, { cookie })
    const html = await tekst(get('/overig/1', { cookie }))
    expect(html).toContain('Meeuwen')
    expect(html).toContain('id="update-2"')
    expect(await zoek(cookie, 'pinnen')).toContain('href="/overig/1#update-2"')
    expect(await zoek(cookie, 'meeuw netten')).toContain('href="/overig/1"')
    expect(await zoek(cookie, 'duiven')).toContain('Niets gevonden')
    expect((await post('/overig', { punt: '' }, { cookie })).status).toBe(400)
    expect((await post('/overig/1/updates/9/bewerken', { tekst: 'x' }, { cookie })).status).toBe(404)
    expect(await tel("audit_log WHERE entiteit = 'overig_punt'")).toBe(4)
  })

  it('laat zoekfilters op eigenaar of status de lijsten weglaten', async () => {
    const { cookie } = await als('bestuur')
    await post('/besluiten', { tekst: 'Kozijnen schilderen' }, { cookie })
    await post('/overig', { punt: 'Kozijnen' }, { cookie })
    expect(await zoek(cookie, 'kozijnen')).toContain('Besluiten <small>1')
    const gefilterd = await tekst(get('/zoeken?q=kozijnen&status=open', { cookie }))
    expect(gefilterd).not.toContain('Besluiten <small>')
    expect(gefilterd).not.toContain('Overige punten <small>')
  })
})

describe('vergadering en notulen', () => {
  it('houdt een vergadering met een besluit vast en verschuift de datum mee', async () => {
    const { cookie } = await als('bestuur')
    await vergadering(1, '2026-03-10')
    await post('/besluiten', { tekst: 'Ja', vergadering: '1' }, { cookie })
    await post('/overig', { punt: 'Iets', tekst: 'Besproken', vergadering: '1' }, { cookie })
    await post('/alv', { tekst: 'Voor de ALV', vergadering: '1' }, { cookie })
    expect((await post('/vergaderingen/1/verwijderen', {}, { cookie })).status).toBe(409)
    await post('/vergaderingen/1/bewerken', { datum: '2026-03-17', type: 'bestuur' }, { cookie })
    for (const t of ['decisions', 'alv_items', 'other_topics', 'other_topic_updates'])
      expect(await tel(`${t} WHERE datum = '2026-03-17'`), t).toBe(1)
    expect(await tekst(get('/vergaderingen', { cookie }))).toContain('Geen actiepunten besproken, 1 besluit')
  })

  it('bouwt de notulen op zoals het Word-document', async () => {
    const { cookie } = await als('bestuur')
    await vergadering(1, '2026-01-10')
    await vergadering(2, '2026-02-10', 'alv')
    await vergadering(3, '2026-03-10')
    await punt(1, 'Lopend punt', '2025-12-01')
    await punt(2, 'Eerder afgerond', '2025-12-01', '2026-01-10')
    await punt(3, 'Tussendoor afgerond', '2025-12-01', '2026-02-01') // voor de ALV van 10 februari
    await punt(4, 'Pas later bedacht', '2026-04-01')
    await sql("INSERT INTO action_item_updates (action_item_id, meeting_id, datum, tekst) VALUES (1, 3, '2026-03-10', 'Offerte binnen')")
    await post('/besluiten', { tekst: 'Akkoord met offerte', vergadering: '3' }, { cookie })
    await post('/besluiten', { tekst: 'Ander besluit', vergadering: '1' }, { cookie })
    await post('/alv', { tekst: 'Begroting', vergadering: '1' }, { cookie })
    await post('/overig', { punt: 'Duiven', ingebracht_door: 'Nr. 12', tekst: 'Pinnen', vergadering: '3' }, { cookie })

    const html = await tekst(get('/vergaderingen/3', { cookie }))
    const volgorde = ['Actielijst', 'Overige besproken punten', 'Besluiten', 'Meenemen naar de volgende ALV', 'Afgehandelde actiepunten']
    const posities = volgorde.map((kop) => html.indexOf(`<h2>${kop}</h2>`))
    expect(posities.every((p, i) => p > 0 && (i === 0 || p > posities[i - 1]!))).toBe(true)
    const deel = (kop: string) => html.slice(html.indexOf(`<h2>${kop}</h2>`)).split('<h2>')[1]!
    expect(deel('Actielijst')).toContain('Lopend punt')
    expect(deel('Actielijst')).toContain('Offerte binnen')
    expect(deel('Actielijst')).not.toContain('Eerder afgerond')
    expect(deel('Actielijst')).not.toContain('Pas later bedacht')
    expect(deel('Besluiten')).toContain('Akkoord met offerte')
    expect(deel('Besluiten')).not.toContain('Ander besluit')
    expect(deel('Meenemen naar de volgende ALV')).toContain('Begroting')
    // Afgerond na de vorige bestuursvergadering (10 januari); de ALV ertussen telt niet mee.
    expect(deel('Afgehandelde actiepunten')).toContain('Tussendoor afgerond')
    expect(deel('Afgehandelde actiepunten')).not.toContain('Eerder afgerond')

    const md = await get('/vergaderingen/3/notulen.md', { cookie })
    expect(md.headers.get('Content-Type')).toContain('text/markdown')
    expect(md.headers.get('Content-Disposition')).toBe('attachment; filename="notulen-2026-03-10-bestuur.md"')
    const markdown = await md.text()
    expect(markdown).toMatch(/^# Bestuursvergadering 10 maart 2026\n\nAanwezig: onbekend\n\n## Actielijst\n\n### Lopend punt \(#1\)\n\nGeen eigenaar\.\n\n- Offerte binnen\n/)
    expect(markdown).toContain('### Duiven\n\nIngebracht door Nr. 12.\n\n- Pinnen\n\n## Besluiten\n\n- Akkoord met offerte\n')
    expect(markdown).toContain('## Afgehandelde actiepunten\n\n- Tussendoor afgerond (#3), afgerond 1 feb 2026\n')

    const afdruk = await tekst(get('/vergaderingen/3/notulen', { cookie }))
    expect(afdruk).toContain('class="afdruk"')
    expect(afdruk).not.toContain('class="zijbalk"')
    expect(afdruk).not.toContain('<form')
  })

  it('laat tijdens het doorlopen ook besluiten, ALV-punten en overige punten vastleggen', async () => {
    const { cookie } = await als('bestuur')
    await vergadering(1, '2026-03-10')
    await punt(1, 'Dak', '2025-12-01')
    const hier = '/vergaderingen/1/doorlopen?punt=1'
    const html = await tekst(get(hier, { cookie }))
    for (const actie of ['/besluiten', '/alv', '/overig']) expect(html).toContain(`action="${actie}"`)
    expect(html.match(new RegExp(`name="terug" value="${hier.replace('?', '\\?')}"`, 'g'))).toHaveLength(3)
    expect(naar(await post('/besluiten', { tekst: 'Ja', vergadering: '1', terug: hier }, { cookie }))).toBe(hier)
    expect(naar(await post('/overig', { punt: 'Duiven', vergadering: '1', terug: hier }, { cookie }))).toBe(hier)
    expect(await tel('decisions WHERE meeting_id = 1')).toBe(1)
    // Een fout bewaart de koppeling met de vergadering en de weg terug.
    const fout = await tekst(post('/alv', { tekst: '   ', vergadering: '1', terug: hier }, { cookie }))
    expect(fout).toContain('name="vergadering" value="1"')
    expect(fout).toContain(`name="terug" value="${hier.replace('?', '?')}"`)
    // Bewerken vanuit de vergadering gaat daarheen terug.
    const bewerk = await tekst(get(`/besluiten/1/bewerken?terug=${encodeURIComponent('/vergaderingen/1#besluiten')}`, { cookie }))
    expect(bewerk).toContain('name="terug" value="/vergaderingen/1#besluiten"')
    expect(naar(await post('/besluiten/1/bewerken', { tekst: 'Nee', vergadering: '1', terug: '/vergaderingen/1#besluiten' }, { cookie }))).toBe('/vergaderingen/1#besluiten')
  })

  it('toont in oude notulen de status van toen en verbergt verwijderen als er iets aan hangt', async () => {
    const { cookie } = await als('bestuur')
    await vergadering(1, '2026-01-10')
    await vergadering(2, '2026-02-10')
    await punt(1, 'Later afgerond', '2025-12-01', '2026-03-01')
    const oud = await tekst(get('/vergaderingen/1/notulen.md', { cookie }))
    expect(oud).toContain('### Later afgerond (#1)\n\nGeen eigenaar.\n')
    expect(await tekst(get('/vergaderingen/1', { cookie }))).not.toContain('Afgerond</span>')
    expect(await tekst(get('/vergaderingen/2/bewerken', { cookie }))).toContain('Vergadering verwijderen')
    await post('/besluiten', { tekst: 'Ja', vergadering: '2' }, { cookie })
    expect(await tekst(get('/vergaderingen/2/bewerken', { cookie }))).not.toContain('Vergadering verwijderen')
  })

  it('toont een lezer de notulen zonder formulieren', async () => {
    const { cookie } = await als('lezer')
    await vergadering(1, '2026-03-10')
    const html = await tekst(get('/vergaderingen/1', { cookie }))
    expect(html).toContain('<h2>Besluiten</h2>')
    expect(html.split('<main')[1]).not.toContain('method="post"')
  })
})
