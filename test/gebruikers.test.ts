import { describe, expect, it } from 'vitest'
import { als, cookieUit, db, get, linkUit, login, maakGebruiker, post, sessieVoor, tel } from './helpers.ts'

const NIEUW = 'mijn-nieuwe-wachtwoord'
const keuze = { naam: 'Nieuw Lid', wachtwoord: NIEUW, herhaling: NIEUW }

async function nodigUit(cookie: string, form: Record<string, string> = {}) {
  return linkUit(await post('/gebruikers/uitnodigen', { email: 'nieuw@test.local', ...form }, { cookie }))
}

describe('uitnodigen', () => {
  it('maakt standaard een lezer aan en logt die in', async () => {
    const { cookie } = await als('admin')
    const link = await nodigUit(cookie, { email: 'Nieuw@Test.local' })
    expect(await (await get(link)).text()).toContain('nieuw@test.local')
    const res = await post(link, keuze)
    expect(res.status).toBe(303)
    expect((await get('/', { cookie: cookieUit(res) })).status).toBe(200)
    expect(await tel("users WHERE email = 'nieuw@test.local' AND rol = 'lezer'")).toBe(1)
    expect((await login('nieuw@test.local', NIEUW)).status).toBe(303)
    expect(await tel("audit_log WHERE actie IN ('uitgenodigd', 'account_aangemaakt')")).toBe(2)
  })

  it('werkt maar een keer, ook bij gelijktijdig gebruik', async () => {
    const { cookie } = await als('admin')
    const link = await nodigUit(cookie)
    const res = await Promise.all([post(link, keuze), post(link, keuze), post(link, keuze)])
    expect(res.map((r) => r.status).sort()).toEqual([303, 410, 410])
    expect((await get(link)).status).toBe(410)
    expect(await tel('users')).toBe(2)
    expect(await tel("audit_log WHERE actie = 'account_aangemaakt'")).toBe(1)
  })

  it('weigert een verlopen, ingetrokken, vervangen of verzonnen link', async () => {
    const { cookie } = await als('admin')
    const oud = await nodigUit(cookie)
    const link = await nodigUit(cookie)
    expect((await get(oud)).status).toBe(410)
    expect((await get(link)).status).toBe(200)
    await db.prepare('UPDATE invites SET expires_at = unixepoch()').run()
    expect((await post(link, keuze)).status).toBe(410)
    const ander = await nodigUit(cookie)
    const { id } = (await db.prepare('SELECT id FROM invites').first<{ id: number }>())!
    await post(`/gebruikers/links/${id}/intrekken`, {}, { cookie })
    expect((await post(ander, keuze)).status).toBe(410)
    expect((await get('/invite/verzonnen')).status).toBe(410)
    expect(await tel('users')).toBe(1)
  })

  it('een afgekeurde invoer verbruikt de link niet', async () => {
    const { cookie } = await als('admin')
    const link = await nodigUit(cookie)
    for (const fout of [
      { ...keuze, wachtwoord: 'elf-tekens!', herhaling: 'elf-tekens!' },
      { ...keuze, herhaling: 'iets-heel-anders' },
      { ...keuze, naam: '  ' },
    ])
      expect((await post(link, fout)).status).toBe(400)
    expect((await post(link, keuze)).status).toBe(303)
  })

  it('weigert een bestaand e-mailadres, een onzinadres en een onbekende rol', async () => {
    const { cookie } = await als('admin')
    const gevallen: Record<string, string>[] = [
      { email: 'ADMIN@test.local' },
      { email: 'geen-adres' },
      { email: 'x@test.local', rol: 'superadmin' },
    ]
    for (const form of gevallen)
      expect((await post('/gebruikers/uitnodigen', form, { cookie })).status).toBe(400)
    expect(await tel('invites')).toBe(0)
  })
})

describe('wachtwoord-reset', () => {
  it('wijzigt het wachtwoord en beëindigt alle bestaande sessies', async () => {
    const { cookie } = await als('admin')
    const id = await maakGebruiker('bestuur')
    const oud = await sessieVoor(id)
    const link = await linkUit(await post(`/gebruikers/${id}/reset`, {}, { cookie }))
    expect((await post(link, { wachtwoord: NIEUW, herhaling: NIEUW })).status).toBe(303)
    expect((await get('/', { cookie: oud })).headers.get('Location')).toBe('/login')
    expect((await login('bestuur@test.local')).status).toBe(401)
    expect((await login('bestuur@test.local', NIEUW)).status).toBe(303)
    expect((await post(link, { wachtwoord: NIEUW, herhaling: NIEUW })).status).toBe(410)
  })

  it('werkt niet meer zodra de gebruiker gedeactiveerd is', async () => {
    const { cookie } = await als('admin')
    const id = await maakGebruiker('bestuur')
    const link = await linkUit(await post(`/gebruikers/${id}/reset`, {}, { cookie }))
    await post(`/gebruikers/${id}/actief`, { actief: '0' }, { cookie })
    expect((await get(link)).status).toBe(410)
    expect((await post(`/gebruikers/${id}/reset`, {}, { cookie })).status).toBe(400)
  })
})

describe('beheer', () => {
  it('wijzigt een rol direct, met auditregel', async () => {
    const admin = await als('admin')
    const lezer = await als('lezer')
    await post(`/gebruikers/${lezer.id}/rol`, { rol: 'admin' }, { cookie: admin.cookie })
    expect((await get('/gebruikers', { cookie: lezer.cookie })).status).toBe(200)
    const regel = await db
      .prepare("SELECT user_id, entiteit_id, details FROM audit_log WHERE actie = 'rol_gewijzigd'")
      .first()
    expect(regel).toEqual({
      user_id: admin.id,
      entiteit_id: lezer.id,
      details: '{"van":"lezer","naar":"admin"}',
    })
  })

  it('deactiveren logt iemand meteen uit', async () => {
    const admin = await als('admin')
    const lid = await als('bestuur')
    await post(`/gebruikers/${lid.id}/actief`, { actief: '0' }, { cookie: admin.cookie })
    expect((await get('/', { cookie: lid.cookie })).headers.get('Location')).toBe('/login')
    expect(await tel('sessions WHERE user_id = ?', lid.id)).toBe(0)
  })

  it('beschermt de laatste actieve admin', async () => {
    const { id, cookie } = await als('admin')
    expect((await post(`/gebruikers/${id}/rol`, { rol: 'lezer' }, { cookie })).status).toBe(400)
    expect((await post(`/gebruikers/${id}/actief`, { actief: '0' }, { cookie })).status).toBe(400)
    expect(await tel("users WHERE rol = 'admin' AND actief = 1")).toBe(1)
    // Een geweigerde wijziging laat geen auditregel achter en logt niemand uit.
    expect(await tel('audit_log')).toBe(0)
    expect(await tel('sessions')).toBe(1)
    await maakGebruiker('admin', 'admin2@test.local')
    expect((await post(`/gebruikers/${id}/rol`, { rol: 'lezer' }, { cookie })).status).toBe(303)
  })

  it('escapet HTML in namen', async () => {
    const { cookie } = await als('admin')
    await maakGebruiker('lezer', 'x@test.local', '<script>alert(1)</script>')
    const tekst = await (await get('/gebruikers', { cookie })).text()
    expect(tekst).toContain('&lt;script&gt;alert(1)')
    expect(tekst).not.toContain('<script>alert')
  })
})
