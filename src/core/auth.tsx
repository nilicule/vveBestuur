import { Hono, type Context } from 'hono'
import { leesFormulier, normaliseerEmail } from './formulier.ts'
import { Melding, pagina } from './layout.tsx'
import { startSessie, stopSessie } from './sessie.ts'
import { hashToken } from './tokens.ts'
import type { AppEnv } from './types.ts'
import {
  controleerWachtwoord,
  hashWachtwoord,
  MAX_WACHTWOORD,
  MIN_WACHTWOORD,
  wachtwoordFout,
} from './wachtwoord.ts'

const MAX_POGINGEN = 5
const VENSTER = 15 * 60

/** Routes die zonder login bereikbaar zijn. */
export const openbaar = new Hono<AppEnv>()

// --- Inloggen ---------------------------------------------------------------

const loginPagina = (c: Context<AppEnv>, fout?: string, email = '', status: 200 | 401 | 429 = 200) =>
  pagina(
    c,
    'Inloggen',
    <>
      {fout && <Melding>{fout}</Melding>}
      <form method="post" action="/login" class="kaart">
        <label>
          E-mailadres
          <input type="email" name="email" value={email} autocomplete="username" required autofocus />
        </label>
        <label>
          Wachtwoord
          <input type="password" name="wachtwoord" autocomplete="current-password" required />
        </label>
        <button>Inloggen</button>
      </form>
    </>,
    status,
  )

openbaar.get('/login', (c) => (c.get('gebruiker') ? c.redirect('/', 303) : loginPagina(c)))

openbaar.post('/login', async (c) => {
  const db = c.env.DB
  const formulier = await leesFormulier(c, 'email', 'wachtwoord')
  const email = normaliseerEmail(formulier.email).slice(0, 254)
  const ip = c.req.header('CF-Connecting-IP') ?? 'onbekend'

  // Tellen en vastleggen in een statement, zodat gelijktijdige pogingen de limiet niet omzeilen.
  const [, poging, gevonden] = await db.batch([
    db.prepare('DELETE FROM login_attempts WHERE tijdstip <= unixepoch() - ?').bind(VENSTER),
    db
      .prepare(
        `INSERT INTO login_attempts (email, ip)
         SELECT ?1, ?2
         WHERE (SELECT COUNT(*) FROM login_attempts WHERE email = ?1 AND ip = ?2) < ?3`,
      )
      .bind(email, ip, MAX_POGINGEN),
    db
      .prepare(
        'SELECT id, password_hash, salt, hash_iteraties FROM users WHERE email = ? AND actief = 1',
      )
      .bind(email),
  ])
  if (!poging?.meta.changes)
    return loginPagina(c, 'Te veel pogingen. Probeer het over een kwartier opnieuw.', email, 429)

  const user = gevonden?.results[0] as
    | { id: number; password_hash: string; salt: string; hash_iteraties: number }
    | undefined
  const klopt = await controleerWachtwoord(
    formulier.wachtwoord.slice(0, MAX_WACHTWOORD + 1),
    user ? { hash: user.password_hash, salt: user.salt, iteraties: user.hash_iteraties } : null,
  )
  if (!user || !klopt)
    return loginPagina(c, 'E-mailadres of wachtwoord klopt niet.', email, 401)

  await db.prepare('DELETE FROM login_attempts WHERE email = ? AND ip = ?').bind(email, ip).run()
  await startSessie(c, user.id)
  return c.redirect('/', 303)
})

// Zonder sessie is uitloggen onschuldig, dus ook deze route is openbaar.
openbaar.post('/logout', async (c) => {
  await stopSessie(c)
  return c.redirect('/login', 303)
})

// --- Uitnodiging en wachtwoord-reset ----------------------------------------

type Invite = { id: number; soort: 'uitnodiging' | 'reset'; email: string }

// Een link is open als hij niet gebruikt of verlopen is, en een resetlink alleen
// zolang de gebruiker actief is.
const OPEN = `i.token_hash = ?1 AND i.used_at IS NULL AND i.expires_at > unixepoch()
  AND (i.soort = 'uitnodiging' OR EXISTS (SELECT 1 FROM users u WHERE u.id = i.user_id AND u.actief = 1))`

const zoekInvite = (db: D1Database, tokenHash: string) =>
  db.prepare(`SELECT i.id, i.soort, i.email FROM invites i WHERE ${OPEN}`).bind(tokenHash).first<Invite>()

const ongeldig = (c: Context<AppEnv>) =>
  pagina(
    c,
    'Link niet geldig',
    <Melding>Deze link is verlopen of al gebruikt. Vraag de beheerder om een nieuwe.</Melding>,
    410,
  )

const invitePagina = (c: Context<AppEnv>, invite: Invite, fout?: string, naam = '') =>
  pagina(
    c,
    invite.soort === 'reset' ? 'Nieuw wachtwoord kiezen' : 'Account aanmaken',
    <>
      {fout && <Melding>{fout}</Melding>}
      <form method="post" class="kaart">
        <label>
          E-mailadres
          <input type="email" value={invite.email} autocomplete="username" readonly />
        </label>
        {invite.soort === 'uitnodiging' && (
          <label>
            Naam
            <input name="naam" value={naam} autocomplete="name" maxlength={100} required />
          </label>
        )}
        <label>
          Wachtwoord <small>minstens {MIN_WACHTWOORD} tekens</small>
          <input
            type="password"
            name="wachtwoord"
            autocomplete="new-password"
            minlength={MIN_WACHTWOORD}
            maxlength={MAX_WACHTWOORD}
            required
          />
        </label>
        <label>
          Herhaal wachtwoord
          <input type="password" name="herhaling" autocomplete="new-password" required />
        </label>
        <button>Opslaan en inloggen</button>
      </form>
    </>,
    fout ? 400 : 200,
  )

openbaar.get('/invite/:token', async (c) => {
  const invite = await zoekInvite(c.env.DB, await hashToken(c.req.param('token')))
  return invite ? invitePagina(c, invite) : ongeldig(c)
})

openbaar.post('/invite/:token', async (c) => {
  const db = c.env.DB
  const tokenHash = await hashToken(c.req.param('token'))
  const invite = await zoekInvite(db, tokenHash)
  if (!invite) return ongeldig(c)

  const f = await leesFormulier(c, 'naam', 'wachtwoord', 'herhaling')
  const naam = f.naam.trim().slice(0, 100)
  const fout =
    (invite.soort === 'uitnodiging' && !naam && 'Vul je naam in.') ||
    wachtwoordFout(f.wachtwoord) ||
    (f.wachtwoord !== f.herhaling && 'De wachtwoorden zijn niet gelijk.')
  if (fout) return invitePagina(c, invite, fout, naam)

  const { hash, salt, iteraties } = await hashWachtwoord(f.wachtwoord)

  // Elk statement controleert zelf of de link nog open is en used_at wordt als laatste
  // gezet. Zo werkt een link maar een keer, ook bij gelijktijdig gebruik.
  const wijziging =
    invite.soort === 'uitnodiging'
      ? [
          db
            .prepare(
              `INSERT INTO users (email, naam, password_hash, salt, hash_iteraties, rol)
               SELECT i.email, ?2, ?3, ?4, ?5, i.rol FROM invites i WHERE ${OPEN}
               ON CONFLICT (email) DO NOTHING`,
            )
            .bind(tokenHash, naam, hash, salt, iteraties),
        ]
      : [
          db
            .prepare(
              `UPDATE users SET password_hash = ?2, salt = ?3, hash_iteraties = ?4
               WHERE id = (SELECT i.user_id FROM invites i WHERE ${OPEN})`,
            )
            .bind(tokenHash, hash, salt, iteraties),
          db
            .prepare(
              `DELETE FROM sessions WHERE user_id = (SELECT i.user_id FROM invites i WHERE ${OPEN})`,
            )
            .bind(tokenHash),
          db
            .prepare(
              `DELETE FROM login_attempts WHERE email = (SELECT i.email FROM invites i WHERE ${OPEN})`,
            )
            .bind(tokenHash),
        ]
  const [resultaat] = await db.batch([
    ...wijziging,
    // De hash is uniek voor dit verzoek, dus deze regel komt er alleen als de wijziging is gelukt.
    db
      .prepare(
        `INSERT INTO audit_log (user_id, actie, entiteit, entiteit_id)
         SELECT id, ?, 'user', id FROM users WHERE email = ? AND password_hash = ?`,
      )
      .bind(
        invite.soort === 'reset' ? 'wachtwoord_gewijzigd' : 'account_aangemaakt',
        invite.email,
        hash,
      ),
    db.prepare(`UPDATE invites AS i SET used_at = unixepoch() WHERE ${OPEN}`).bind(tokenHash),
  ])
  if (!resultaat?.meta.changes) return ongeldig(c)

  const user = await db
    .prepare('SELECT id FROM users WHERE email = ?')
    .bind(invite.email)
    .first<{ id: number }>()
  if (!user) return ongeldig(c)
  await startSessie(c, user.id)
  return c.redirect('/', 303)
})
