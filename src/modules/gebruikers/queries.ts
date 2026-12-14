import { auditRegel } from '../../core/audit.ts'
import type { Rol } from '../../core/permissies.ts'
import { hashToken, nieuwToken } from '../../core/tokens.ts'

export const INVITE_DUUR = 7 * 24 * 60 * 60

export type GebruikerRij = {
  id: number
  email: string
  naam: string
  rol: Rol
  actief: number
  created_at: number
}
export type InviteRij = {
  id: number
  soort: 'uitnodiging' | 'reset'
  email: string
  rol: Rol | null
  expires_at: number
}

export async function overzicht(db: D1Database) {
  const [gebruikers, invites] = await db.batch([
    db.prepare(
      'SELECT id, email, naam, rol, actief, created_at FROM users ORDER BY actief DESC, naam COLLATE NOCASE',
    ),
    db.prepare(
      `SELECT id, soort, email, rol, expires_at FROM invites
       WHERE used_at IS NULL AND expires_at > unixepoch() ORDER BY expires_at`,
    ),
  ])
  return {
    gebruikers: (gebruikers?.results ?? []) as GebruikerRij[],
    invites: (invites?.results ?? []) as InviteRij[],
  }
}

export const zoekGebruiker = (db: D1Database, id: number) =>
  db
    .prepare('SELECT id, email, naam, rol, actief, created_at FROM users WHERE id = ?')
    .bind(id)
    .first<GebruikerRij>()

/** Maakt een eenmalige link. Een eerdere open link van dezelfde soort vervalt. */
export async function maakInvite(
  db: D1Database,
  adminId: number,
  invite:
    | { soort: 'uitnodiging'; email: string; rol: Rol }
    | { soort: 'reset'; email: string; userId: number },
): Promise<string> {
  const token = nieuwToken()
  const rol = invite.soort === 'uitnodiging' ? invite.rol : null
  const userId = invite.soort === 'reset' ? invite.userId : null
  await db.batch([
    db
      .prepare('DELETE FROM invites WHERE email = ? AND soort = ? AND used_at IS NULL')
      .bind(invite.email, invite.soort),
    db
      .prepare(
        `INSERT INTO invites (token_hash, soort, email, rol, user_id, created_by, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, unixepoch() + ?)`,
      )
      .bind(await hashToken(token), invite.soort, invite.email, rol, userId, adminId, INVITE_DUUR),
    auditRegel(db, {
      userId: adminId,
      actie: invite.soort === 'reset' ? 'resetlink_gemaakt' : 'uitgenodigd',
      entiteit: 'user',
      entiteitId: userId,
      details: { email: invite.email, ...(rol && { rol }) },
    }),
  ])
  return token
}

export const trekInviteIn = (db: D1Database, adminId: number, id: number) =>
  db.batch([
    db.prepare('DELETE FROM invites WHERE id = ? AND used_at IS NULL').bind(id),
    auditRegel(db, { userId: adminId, actie: 'link_ingetrokken', entiteit: 'invite', entiteitId: id }),
  ])

const ANDERE_ADMIN = `EXISTS (SELECT 1 FROM users a WHERE a.rol = 'admin' AND a.actief = 1 AND a.id <> ?)`

/** False als dit de laatste actieve admin zou degraderen. */
export async function wijzigRol(db: D1Database, adminId: number, user: GebruikerRij, rol: Rol) {
  const mits = { sql: `(? = 'admin' OR ${ANDERE_ADMIN})`, waarden: [rol, user.id] }
  const [, wijziging] = await db.batch([
    auditRegel(
      db,
      {
        userId: adminId,
        actie: 'rol_gewijzigd',
        entiteit: 'user',
        entiteitId: user.id,
        details: { van: user.rol, naar: rol },
      },
      mits,
    ),
    db
      .prepare(`UPDATE users SET rol = ? WHERE id = ? AND ${mits.sql}`)
      .bind(rol, user.id, ...mits.waarden),
  ])
  return wijziging!.meta.changes > 0
}

/** False als dit de laatste actieve admin zou deactiveren. */
export async function zetActief(db: D1Database, adminId: number, user: GebruikerRij, actief: boolean) {
  const waarde = actief ? 1 : 0
  const mits = { sql: `(? = 1 OR ${ANDERE_ADMIN})`, waarden: [waarde, user.id] }
  const [, wijziging] = await db.batch([
    auditRegel(
      db,
      {
        userId: adminId,
        actie: actief ? 'geactiveerd' : 'gedeactiveerd',
        entiteit: 'user',
        entiteitId: user.id,
      },
      mits,
    ),
    db
      .prepare(`UPDATE users SET actief = ? WHERE id = ? AND ${mits.sql}`)
      .bind(waarde, user.id, ...mits.waarden),
    // Alleen als het deactiveren echt gelukt is: uitloggen en oude resetlinks laten vervallen.
    db
      .prepare(
        'DELETE FROM sessions WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND actief = 0)',
      )
      .bind(user.id),
    db
      .prepare(
        `DELETE FROM invites WHERE user_id = ?1 AND used_at IS NULL
         AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND actief = 0)`,
      )
      .bind(user.id),
  ])
  return wijziging!.meta.changes > 0
}

export const emailBestaat = async (db: D1Database, email: string) =>
  (await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) !== null
