import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { openbaar } from './core/auth.tsx'
import { csrf } from './core/csrf.ts'
import { Melding, pagina } from './core/layout.tsx'
import { laadSessie, vereistLogin } from './core/sessie.ts'
import type { AppEnv } from './core/types.ts'
import { modules } from './modules/index.ts'

const menu = modules.flatMap((m) => m.menu ?? [])
const app = new Hono<AppEnv>()

app.use(
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
    // Niet "no-referrer": dan sturen browsers "Origin: null" en weigert de CSRF-check alles.
    referrerPolicy: 'same-origin',
  }),
)
app.use(async (c, next) => {
  c.set('menu', menu)
  await next()
  c.header('Cache-Control', 'no-store')
})
app.use(csrf)
app.use(bodyLimit({ maxSize: 256 * 1024 }))
app.use(laadSessie)

app.route('/', openbaar)
// Alles wat hierna komt, zit achter login, ook onbekende paden.
app.use(vereistLogin)
for (const m of modules) app.route(m.pad, m.routes)

app.notFound((c) => pagina(c, 'Niet gevonden', <p>Deze pagina bestaat niet.</p>, 404))

app.onError((err, c) => {
  if (err instanceof HTTPException)
    return pagina(c, 'Dat lukt niet', <Melding>{err.message}</Melding>, err.status as 400)
  // Geen uitnodigingstokens in de logs.
  const pad = c.req.path.replace(/^\/invite\/.*/, '/invite/:token')
  console.error(JSON.stringify({ bericht: err.message, stack: err.stack, methode: c.req.method, pad }))
  return pagina(
    c,
    'Er ging iets mis',
    c.env.ENVIRONMENT === 'development' ? (
      <pre>{err.stack}</pre>
    ) : (
      <p>Probeer het later opnieuw.</p>
    ),
    500,
  )
})

export default app
