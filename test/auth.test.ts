import { describe, expect, it } from 'vitest'
import { hashWachtwoord, controleerWachtwoord } from '../src/core/wachtwoord.ts'
import { als, cookieUit, db, get, login, maakGebruiker, post, sessieVoor, tel } from './helpers.ts'

describe('wachtwoord', () => {
  it('gebruikt 100.000 iteraties en een eigen salt per hash', async () => {
    const a = await hashWachtwoord('correct paard batterij')
    const b = await hashWachtwoord('correct paard batterij')
    expect(a.iteraties).toBe(100_000)
    expect(a.salt).not.toBe(b.salt)
    expect(await controleerWachtwoord('correct paard batterij', a)).toBe(true)
    expect(await controleerWachtwoord('correct paard batterijj', a)).toBe(false)
    expect(await controleerWachtwoord('wat dan ook', null)).toBe(false)
  })
})

describe('login', () => {
  it('logt in, ook met hoofdletters in het e-mailadres', async () => {
    await maakGebruiker('bestuur')
    const res = await login('  Bestuur@Test.local ')
    expect(res.status).toBe(303)
    expect(res.headers.get('Location')).toBe('/')
    expect((await get('/', { cookie: cookieUit(res) })).status).toBe(200)
  })

  it('geeft dezelfde melding bij fout wachtwoord, onbekend en inactief account', async () => {
    const id = await maakGebruiker('bestuur')
    const fout = await login('bestuur@test.local', 'fout-wachtwoord')
    const onbekend = await login('niemand@test.local')
    await db.prepare('UPDATE users SET actief = 0 WHERE id = ?').bind(id).run()
    const inactief = await login('bestuur@test.local')
    for (const res of [fout, onbekend, inactief]) {
      expect(res.status).toBe(401)
      expect(res.headers.get('Set-Cookie')).toBeNull()
      expect(await res.text()).toContain('E-mailadres of wachtwoord klopt niet.')
    }
  })

  it('zet Secure in productie en alleen in development niet', async () => {
    await maakGebruiker('bestuur')
    const dev = (await login('bestuur@test.local')).headers.get('Set-Cookie')!
    const prod = (
      await login('bestuur@test.local', undefined, { env: { ENVIRONMENT: 'production' } })
    ).headers.get('Set-Cookie')!
    expect(dev).not.toContain('Secure')
    for (const deel of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Max-Age=2592000'])
      expect(prod).toContain(deel)
  })

  it('bewaart alleen de hash van het sessietoken', async () => {
    await maakGebruiker('bestuur')
    const token = cookieUit(await login('bestuur@test.local')).split('=')[1]!
    expect(token).toHaveLength(43)
    expect(await tel('sessions')).toBe(1)
    expect(await tel('sessions WHERE token_hash = ?', token)).toBe(0)
  })
})

describe('rate limiting', () => {
  const vanaf = (ip: string) => ({ headers: { 'CF-Connecting-IP': ip } })

  it('blokkeert na 5 mislukte pogingen, per e-mail en IP, voor 15 minuten', async () => {
    await maakGebruiker('bestuur')
    for (let i = 0; i < 5; i++)
      expect((await login('bestuur@test.local', 'fout', vanaf('1.1.1.1'))).status).toBe(401)
    expect((await login('bestuur@test.local', undefined, vanaf('1.1.1.1'))).status).toBe(429)
    expect((await login('bestuur@test.local', undefined, vanaf('2.2.2.2'))).status).toBe(303)
    await db.prepare('UPDATE login_attempts SET tijdstip = tijdstip - 900').run()
    expect((await login('bestuur@test.local', undefined, vanaf('1.1.1.1'))).status).toBe(303)
  })

  it('laat bij gelijktijdige pogingen niet meer dan 5 door', async () => {
    await maakGebruiker('bestuur')
    const res = await Promise.all(
      Array.from({ length: 12 }, () => login('bestuur@test.local', 'fout', vanaf('1.1.1.1'))),
    )
    expect(res.filter((r) => r.status === 401)).toHaveLength(5)
  })

  it('begint opnieuw te tellen na een geslaagde login', async () => {
    await maakGebruiker('bestuur')
    for (let i = 0; i < 4; i++) await login('bestuur@test.local', 'fout')
    expect((await login('bestuur@test.local')).status).toBe(303)
    expect(await tel('login_attempts')).toBe(0)
  })
})

describe('sessie', () => {
  it('uitloggen maakt het token ongeldig', async () => {
    const { cookie } = await als('bestuur')
    expect((await post('/logout', {}, { cookie })).status).toBe(303)
    expect((await get('/', { cookie })).headers.get('Location')).toBe('/login')
    expect(await tel('sessions')).toBe(0)
  })

  it('een verlopen sessie en een onbekend token leiden naar /login', async () => {
    const { cookie } = await als('bestuur')
    await db.prepare('UPDATE sessions SET expires_at = unixepoch() - 1').run()
    for (const k of [cookie, 'sessie=verzonnen'])
      expect((await get('/', { cookie: k })).headers.get('Location')).toBe('/login')
  })

  it('geldt niet voor een inactieve gebruiker, ook als de sessie nog bestaat', async () => {
    const { id, cookie } = await als('bestuur')
    await db.prepare('UPDATE users SET actief = 0 WHERE id = ?').bind(id).run()
    expect((await get('/', { cookie })).headers.get('Location')).toBe('/login')
  })

  it('wordt verlengd bij gebruik, hooguit een keer per dag', async () => {
    const id = await maakGebruiker('bestuur')
    const cookie = await sessieVoor(id)
    expect((await get('/', { cookie })).headers.get('Set-Cookie')).toBeNull()
    await db
      .prepare('UPDATE sessions SET last_used_at = unixepoch() - 90000, expires_at = unixepoch() + 60')
      .run()
    expect((await get('/', { cookie })).headers.get('Set-Cookie')).toContain('Max-Age=2592000')
    expect(await tel('sessions WHERE expires_at > unixepoch() + 2591000')).toBe(1)
  })
})

describe('csrf', () => {
  it('weigert een vreemde, ontbrekende of null-Origin', async () => {
    const { id, cookie } = await als('admin')
    const gevallen: Record<string, string>[] = [
      { Origin: 'https://kwaad.example' },
      { Origin: 'http://localhost.kwaad.example' },
      { Origin: 'null' },
      { Origin: '', Referer: 'https://kwaad.example/localhost' },
    ]
    for (const headers of gevallen) {
      const res = await post(`/gebruikers/${id}/reset`, {}, { cookie, headers })
      expect(res.status, JSON.stringify(headers)).toBe(403)
    }
    expect(await tel('invites')).toBe(0)
  })

  it('valt terug op Referer als Origin ontbreekt', async () => {
    const app = (await import('../src/index.tsx')).default
    const { env } = await import('cloudflare:workers')
    const doe = (headers: Record<string, string>) =>
      app.request('http://localhost/logout', { method: 'POST', headers }, env)
    expect((await doe({ Referer: 'http://localhost/gebruikers' })).status).toBe(303)
    expect((await doe({ Referer: 'https://kwaad.example/' })).status).toBe(403)
    expect((await doe({})).status).toBe(403)
  })
})

describe('foutafhandeling', () => {
  it('toont alleen in development een stacktrace', async () => {
    const { cookie } = await als('admin')
    await db.prepare('DROP TABLE invites').run()
    const dev = await (await get('/gebruikers', { cookie })).text()
    const res = await get('/gebruikers', { cookie, env: { ENVIRONMENT: 'production' } })
    expect(dev).toContain('no such table')
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('no such table')
  })
})
