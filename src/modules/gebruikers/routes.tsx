import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { isEmail, leesFormulier, normaliseerEmail } from '../../core/formulier.ts'
import { toonTijdstip } from '../../core/datum.ts'
import { Melding, pagina } from '../../core/layout.tsx'
import type { Module } from '../../core/module.ts'
import { isRol, ROL_LABELS, ROLLEN, vereist, type Rol } from '../../core/permissies.ts'
import type { AppEnv } from '../../core/types.ts'
import {
  emailBestaat,
  maakInvite,
  overzicht,
  trekInviteIn,
  wijzigRol,
  zetActief,
  zoekGebruiker,
} from './queries.ts'

const beheren = vereist('gebruikers.beheren')
const routes = new Hono<AppEnv>()

const RolKeuze = ({ gekozen, label }: { gekozen: Rol; label?: string }) => (
  <select name="rol" aria-label={label}>
    {[...ROLLEN].reverse().map((r) => (
      <option value={r} selected={r === gekozen}>
        {ROL_LABELS[r]}
      </option>
    ))}
  </select>
)

async function toon(
  c: Context<AppEnv>,
  opties: { fout?: string; link?: { url: string; voor: string } } = {},
) {
  const { gebruikers, invites } = await overzicht(c.env.DB)
  return pagina(
    c,
    'Gebruikers',
    <>
      {opties.fout && <Melding>{opties.fout}</Melding>}
      {opties.link && (
        <section class="kaart link">
          <h2>Link voor {opties.link.voor}</h2>
          <p>
            Deze link is 7 dagen geldig, werkt één keer en wordt hierna niet meer getoond. Kopieer
            hem nu en deel hem zelf.
          </p>
          <div class="rij">
            <input id="link" value={opties.link.url} readonly aria-label="Link" />
            <button type="button" data-kopieer="link">
              Kopiëren
            </button>
          </div>
        </section>
      )}
      <div class="tabel">
        <table>
          <thead>
            <tr>
              <th>Naam</th>
              <th>E-mail</th>
              <th>Rol</th>
              <th>Acties</th>
            </tr>
          </thead>
          <tbody>
            {gebruikers.map((g) => (
              <tr class={g.actief ? undefined : 'inactief'}>
                <td>
                  {g.naam} {!g.actief && <span class="badge">gedeactiveerd</span>}
                </td>
                <td>{g.email}</td>
                <td>
                  <form method="post" action={`/gebruikers/${g.id}/rol`} class="rij">
                    <RolKeuze gekozen={g.rol} label={`Rol van ${g.naam}`} />
                    <button class="stil">Wijzig</button>
                  </form>
                </td>
                <td>
                  <div class="rij">
                    {g.actief === 1 && (
                      <form method="post" action={`/gebruikers/${g.id}/reset`}>
                        <button class="stil">Resetlink</button>
                      </form>
                    )}
                    <form method="post" action={`/gebruikers/${g.id}/actief`}>
                      <input type="hidden" name="actief" value={g.actief ? '0' : '1'} />
                      <button class="stil">{g.actief ? 'Deactiveren' : 'Activeren'}</button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Iemand uitnodigen</h2>
      <form method="post" action="/gebruikers/uitnodigen" class="rij">
        <input type="email" name="email" placeholder="naam@voorbeeld.nl" aria-label="E-mailadres" required />
        <RolKeuze gekozen="lezer" label="Rol" />
        <button>Maak uitnodigingslink</button>
      </form>

      {invites.length > 0 && (
        <>
          <h2>Openstaande links</h2>
          <ul class="lijst">
            {invites.map((i) => (
              <li class="rij">
                <span>
                  {i.email}{' '}
                  <small>
                    {i.soort === 'reset' ? 'Wachtwoord-reset' : `Uitnodiging als ${ROL_LABELS[i.rol!]}`},
                    geldig tot {toonTijdstip(i.expires_at)}
                  </small>
                </span>
                <form method="post" action={`/gebruikers/links/${i.id}/intrekken`}>
                  <button class="stil">Intrekken</button>
                </form>
              </li>
            ))}
          </ul>
        </>
      )}
    </>,
    opties.fout ? 400 : 200,
  )
}

const inviteUrl = (c: Context<AppEnv>, token: string) =>
  `${new URL(c.req.url).origin}/invite/${token}`

async function gebruikerUitPad(c: Context<AppEnv>) {
  const gebruiker = await zoekGebruiker(c.env.DB, Number(c.req.param('id')))
  if (!gebruiker) throw new HTTPException(404, { message: 'Deze gebruiker bestaat niet.' })
  return gebruiker
}

const LAATSTE_ADMIN = 'Er moet minstens één actieve beheerder overblijven.'

routes.get('/', beheren, (c) => toon(c))

routes.post('/uitnodigen', beheren, async (c) => {
  const f = await leesFormulier(c, 'email', 'rol')
  const email = normaliseerEmail(f.email)
  const rol = f.rol || 'lezer'
  if (!isEmail(email)) return toon(c, { fout: 'Vul een geldig e-mailadres in.' })
  if (!isRol(rol)) return toon(c, { fout: 'Kies een geldige rol.' })
  if (await emailBestaat(c.env.DB, email))
    return toon(c, { fout: `${email} heeft al een account. Maak zo nodig een resetlink.` })
  const token = await maakInvite(c.env.DB, c.get('gebruiker')!.id, { soort: 'uitnodiging', email, rol })
  return toon(c, { link: { url: inviteUrl(c, token), voor: email } })
})

routes.post('/:id{[0-9]+}/reset', beheren, async (c) => {
  const user = await gebruikerUitPad(c)
  if (!user.actief) return toon(c, { fout: 'Activeer deze gebruiker eerst.' })
  const token = await maakInvite(c.env.DB, c.get('gebruiker')!.id, {
    soort: 'reset',
    email: user.email,
    userId: user.id,
  })
  return toon(c, { link: { url: inviteUrl(c, token), voor: user.naam } })
})

routes.post('/:id{[0-9]+}/rol', beheren, async (c) => {
  const user = await gebruikerUitPad(c)
  const { rol } = await leesFormulier(c, 'rol')
  if (!isRol(rol)) return toon(c, { fout: 'Kies een geldige rol.' })
  if (rol !== user.rol && !(await wijzigRol(c.env.DB, c.get('gebruiker')!.id, user, rol)))
    return toon(c, { fout: LAATSTE_ADMIN })
  return c.redirect('/gebruikers', 303)
})

routes.post('/:id{[0-9]+}/actief', beheren, async (c) => {
  const user = await gebruikerUitPad(c)
  const { actief } = await leesFormulier(c, 'actief')
  if (actief !== '0' && actief !== '1') return toon(c, { fout: 'Ongeldige keuze.' })
  if (!(await zetActief(c.env.DB, c.get('gebruiker')!.id, user, actief === '1')))
    return toon(c, { fout: LAATSTE_ADMIN })
  return c.redirect('/gebruikers', 303)
})

routes.post('/links/:id{[0-9]+}/intrekken', beheren, async (c) => {
  await trekInviteIn(c.env.DB, c.get('gebruiker')!.id, Number(c.req.param('id')))
  return c.redirect('/gebruikers', 303)
})

export const gebruikers: Module = {
  pad: '/gebruikers',
  routes,
  menu: [{ label: 'Gebruikers', href: '/gebruikers', recht: 'gebruikers.beheren' }],
}
