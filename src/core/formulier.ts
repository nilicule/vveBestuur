import type { Context } from 'hono'

/** Leest tekstvelden uit een formulier; ontbrekende velden en bestanden worden ''. */
export async function leesFormulier<K extends string>(
  c: Context,
  ...velden: K[]
): Promise<Record<K, string>> {
  const body = await c.req.parseBody()
  return Object.fromEntries(
    velden.map((v) => [v, typeof body[v] === 'string' ? body[v] : '']),
  ) as Record<K, string>
}

export const normaliseerEmail = (email: string) => email.trim().toLowerCase()
export const isEmail = (email: string) =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
