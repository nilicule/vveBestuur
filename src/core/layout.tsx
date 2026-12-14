import type { Context } from 'hono'
import { html } from 'hono/html'
import type { Child } from 'hono/jsx'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { mag, ROL_LABELS } from './permissies.ts'
import type { AppEnv } from './types.ts'

export function pagina(
  c: Context<AppEnv>,
  titel: string,
  inhoud: Child,
  status: ContentfulStatusCode = 200,
) {
  const gebruiker = c.get('gebruiker')
  const menu = gebruiker ? c.get('menu').filter((m) => mag(gebruiker.rol, m.recht)) : []
  const pad = new URL(c.req.url).pathname
  return c.html(
    html`<!DOCTYPE html>${(
      <html lang="nl">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{titel} · Bestuursportaal</title>
          <link rel="stylesheet" href="/style.css" />
          <script src="/app.js" defer></script>
        </head>
        <body>
          {gebruiker && (
            <header class="kop">
              <a class="merk" href="/">Bestuursportaal</a>
              <nav aria-label="Hoofdmenu">
                {menu.map((m) => (
                  <a href={m.href} aria-current={pad === m.href ? 'page' : undefined}>
                    {m.label}
                  </a>
                ))}
              </nav>
              <form method="post" action="/logout" class="wie">
                <span>
                  {gebruiker.naam} <small>({ROL_LABELS[gebruiker.rol]})</small>
                </span>
                <button class="stil">Uitloggen</button>
              </form>
            </header>
          )}
          <main class={gebruiker ? undefined : 'smal'}>
            <h1>{titel}</h1>
            {inhoud}
          </main>
        </body>
      </html>
    )}`,
    status,
  )
}

export const Melding = ({ soort = 'fout', children }: { soort?: 'fout' | 'ok'; children: Child }) => (
  <p class={`melding ${soort}`} role={soort === 'fout' ? 'alert' : 'status'}>
    {children}
  </p>
)

const datumFormaat = new Intl.DateTimeFormat('nl-NL', {
  dateStyle: 'medium',
  timeZone: 'Europe/Amsterdam',
})
export const toonDatum = (unix: number) => datumFormaat.format(unix * 1000)
