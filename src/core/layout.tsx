import type { Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { html } from 'hono/html'
import type { Child } from 'hono/jsx'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { mag, ROL_LABELS } from './permissies.ts'
import type { AppEnv, Gebruiker } from './types.ts'

const THEMAS = { systeem: 'Systeem', licht: 'Licht', donker: 'Donker' } as const

/** De keuze wordt in de browser gezet; hier lezen we hem, zodat de pagina direct goed laadt. */
function leesThema(c: Context<AppEnv>): string {
  const thema = getCookie(c, 'thema')
  if (!thema || !Object.hasOwn(THEMAS, thema)) return 'systeem'
  // Safari bewaart cookies uit JavaScript maar 7 dagen; een cookie van de server wel een jaar.
  setCookie(c, 'thema', thema, {
    path: '/',
    maxAge: 365 * 24 * 60 * 60,
    sameSite: 'Lax',
    secure: c.env.ENVIRONMENT !== 'development',
  })
  return thema
}

/** Een pagina zonder zijbalk, om af te drukken. */
export function afdruk(c: Context<AppEnv>, titel: string, inhoud: Child) {
  return c.html(
    html`<!DOCTYPE html>${(
      <html lang="nl" data-thema={leesThema(c)}>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{titel} | Bestuursportaal</title>
          <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
          <link rel="stylesheet" href="/style.css" />
          <script src="/app.js" defer></script>
        </head>
        <body class="afdruk">
          <main>
            <h1>{titel}</h1>
            {inhoud}
          </main>
        </body>
      </html>
    )}`,
  )
}

export function pagina(
  c: Context<AppEnv>,
  titel: string,
  inhoud: Child,
  status: ContentfulStatusCode = 200,
) {
  const gebruiker = c.get('gebruiker')
  const thema = leesThema(c)
  const kern = (
    <main>
      <h1>{titel}</h1>
      {inhoud}
    </main>
  )
  return c.html(
    html`<!DOCTYPE html>${(
      <html lang="nl" data-thema={thema}>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{titel} | Bestuursportaal</title>
          <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
          <link rel="stylesheet" href="/style.css" />
          <script src="/app.js" defer></script>
        </head>
        {gebruiker ? (
          <body class="portaal">
            <Zijbalk c={c} gebruiker={gebruiker} thema={thema} />
            {kern}
          </body>
        ) : (
          <body class="buiten">
            <Gevel />
            {kern}
          </body>
        )}
      </html>
    )}`,
    status,
  )
}

function Zijbalk({ c, gebruiker, thema }: { c: Context<AppEnv>; gebruiker: Gebruiker; thema: string }) {
  const pad = new URL(c.req.url).pathname
  return (
    <header class="zijbalk">
      <a class="merk" href="/">
        <img src="/favicon.svg" alt="" width="28" height="28" />
        Bestuursportaal
      </a>
      <nav aria-label="Hoofdmenu">
        {c
          .get('menu')
          .filter((m) => mag(gebruiker.rol, m.recht))
          .map((m) => (
            <a
              href={m.href}
              aria-current={pad === m.href || pad.startsWith(`${m.href}/`) ? 'page' : undefined}
            >
              {m.label}
            </a>
          ))}
      </nav>
      <div class="wie">
        <fieldset class="thema" hidden>
          <legend class="alleen-voorlezen">Weergave</legend>
          {Object.entries(THEMAS).map(([waarde, label]) => (
            <label>
              <input type="radio" name="thema" value={waarde} checked={waarde === thema} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <div class="ik">
          <strong>{gebruiker.naam}</strong>
          <small>{ROL_LABELS[gebruiker.rol]}</small>
        </div>
        <form method="post" action="/logout">
          <button class="stil">Uitloggen</button>
        </form>
      </div>
    </header>
  )
}

// Verlichte ramen op de loginpagina: een vast patroon, puur decoratief.
const VERLICHT = new Set([2, 5, 9, 11, 12, 18, 22, 25, 27, 31, 36, 38, 41])
const Gevel = () => (
  <svg class="gevel" viewBox="0 0 300 470" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
    {Array.from({ length: 45 }, (_, i) => (
      <rect
        x={24 + (i % 5) * 54}
        y={24 + Math.floor(i / 5) * 52}
        width="36"
        height="36"
        rx="2"
        class={VERLICHT.has(i) ? 'aan' : undefined}
      />
    ))}
  </svg>
)

export const Melding = ({ soort = 'fout', children }: { soort?: 'fout' | 'ok'; children: Child }) => (
  <p class={`melding ${soort}`} role={soort === 'fout' ? 'alert' : 'status'}>
    {children}
  </p>
)
