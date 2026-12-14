import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { hashToken, nieuwToken } from './tokens.ts'
import type { AppEnv, Gebruiker } from './types.ts'

const COOKIE = 'sessie'
const DAG = 24 * 60 * 60
export const SESSIE_DUUR = 30 * DAG

const nu = () => Math.floor(Date.now() / 1000)

// Alleen expliciet "development" zet Secure uit; een ontbrekende waarde blijft veilig.
const cookieOpties = (c: Context<AppEnv>) => ({
  path: '/',
  httpOnly: true,
  secure: c.env.ENVIRONMENT !== 'development',
  sameSite: 'Lax' as const,
})

const zetCookie = (c: Context<AppEnv>, token: string) =>
  setCookie(c, COOKIE, token, { ...cookieOpties(c), maxAge: SESSIE_DUUR })

export async function startSessie(c: Context<AppEnv>, userId: number) {
  const token = nieuwToken()
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(nu()),
    c.env.DB
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await hashToken(token), userId, nu() + SESSIE_DUUR),
  ])
  zetCookie(c, token)
}

export async function stopSessie(c: Context<AppEnv>) {
  const token = getCookie(c, COOKIE)
  if (token)
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(await hashToken(token))
      .run()
  deleteCookie(c, COOKIE, cookieOpties(c))
}

/** Zet c.var.gebruiker als er een geldige sessie van een actieve gebruiker is. */
export const laadSessie = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, COOKIE)
  if (token) {
    const tokenHash = await hashToken(token)
    const rij = await c.env.DB.prepare(
      `SELECT u.id, u.email, u.naam, u.rol, s.last_used_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.actief = 1`,
    )
      .bind(tokenHash, nu())
      .first<Gebruiker & { last_used_at: number }>()
    if (rij) {
      const { last_used_at, ...gebruiker } = rij
      c.set('gebruiker', gebruiker)
      // Hooguit een keer per dag verlengen, om D1-writes te sparen.
      if (last_used_at <= nu() - DAG) {
        await c.env.DB.prepare(
          'UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE token_hash = ?',
        )
          .bind(nu(), nu() + SESSIE_DUUR, tokenHash)
          .run()
        zetCookie(c, token)
      }
    }
  }
  await next()
})

export const vereistLogin = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('gebruiker')) return c.redirect('/login', 303)
  await next()
})
