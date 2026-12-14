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

/** Leest een veld dat vaker kan voorkomen, zoals een groep vinkjes. */
export async function leesLijst(c: Context, veld: string): Promise<string[]> {
  const waarde = (await c.req.parseBody({ all: true }))[veld]
  return [waarde ?? []].flat().filter((w): w is string => typeof w === 'string')
}

export const normaliseerEmail = (email: string) => email.trim().toLowerCase()
export const isEmail = (email: string) =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
