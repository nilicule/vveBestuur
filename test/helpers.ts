import { env } from 'cloudflare:workers'
import app from '../src/index.tsx'
import type { Rol } from '../src/core/permissies.ts'
import { hashToken } from '../src/core/tokens.ts'
import { hashWachtwoord } from '../src/core/wachtwoord.ts'

export const ORIGIN = 'http://localhost'
export const WACHTWOORD = 'een-prima-wachtwoord'
export const db = env.DB

// Een keer rekenen is genoeg; de hash zelf wordt in wachtwoord.test.ts getest.
const vasteHash = hashWachtwoord(WACHTWOORD)

export type Formulier = Record<string, string | string[]>
type Opties = {
  cookie?: string
  form?: Formulier
  headers?: Record<string, string>
  env?: Partial<Env>
}

const codeer = (form: Formulier = {}) =>
  new URLSearchParams(Object.entries(form).flatMap(([k, v]) => [v].flat().map((w) => [k, w])))

export async function vraag(methode: string, pad: string, o: Opties = {}): Promise<Response> {
  const headers = new Headers({
    ...(methode === 'GET' ? {} : { Origin: ORIGIN }),
    ...(o.cookie ? { Cookie: o.cookie } : {}),
    ...o.headers,
  })
  return app.request(
    ORIGIN + pad,
    { method: methode, headers, body: methode === 'GET' ? undefined : codeer(o.form) },
    { ...env, ...o.env },
  )
}
export const get = (pad: string, o?: Opties) => vraag('GET', pad, o)
export const post = (pad: string, form: Formulier = {}, o?: Opties) =>
  vraag('POST', pad, { ...o, form })

export async function maakGebruiker(rol: Rol, email = `${rol}@test.local`, naam = `Test ${rol}`) {
  const { hash, salt, iteraties } = await vasteHash
  const rij = await db
    .prepare(
      `INSERT INTO users (email, naam, password_hash, salt, hash_iteraties, rol)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .bind(email, naam, hash, salt, iteraties, rol)
    .first<{ id: number }>()
  return rij!.id
}

export async function sessieVoor(userId: number): Promise<string> {
  const token = crypto.randomUUID()
  await db
    .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, unixepoch() + 2592000)')
    .bind(await hashToken(token), userId)
    .run()
  return `sessie=${token}`
}

export async function als(rol: Rol) {
  const id = await maakGebruiker(rol)
  return { id, cookie: await sessieVoor(id) }
}

export const login = (email: string, wachtwoord = WACHTWOORD, o?: Opties) =>
  post('/login', { email, wachtwoord }, o)

export const cookieUit = (res: Response) => res.headers.get('Set-Cookie')?.split(';')[0] ?? ''

export async function linkUit(res: Response): Promise<string> {
  const pad = (await res.text()).match(/\/invite\/[\w-]{43}/)?.[0]
  if (!pad) throw new Error('Geen link gevonden in de pagina')
  return pad
}

export const tel = async (sql: string, ...args: unknown[]) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).bind(...args).first<{ n: number }>())!.n
