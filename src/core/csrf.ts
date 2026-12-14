import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import type { AppEnv } from './types.ts'

const VEILIG = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Schrijvende verzoeken moeten aantoonbaar van onze eigen origin komen. */
export const csrf = createMiddleware<AppEnv>(async (c, next) => {
  if (!VEILIG.has(c.req.method)) {
    const herkomst = c.req.header('Origin') ?? originVan(c.req.header('Referer'))
    if (herkomst !== new URL(c.req.url).origin)
      throw new HTTPException(403, { message: 'Dit verzoek kwam niet van het portaal zelf.' })
  }
  await next()
})

function originVan(url: string | undefined): string | null {
  return url && URL.canParse(url) ? new URL(url).origin : null
}
