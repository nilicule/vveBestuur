import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import type { AppEnv } from './types.ts'

export const ROLLEN = ['admin', 'bestuur', 'lezer'] as const
export type Rol = (typeof ROLLEN)[number]

export const ROL_LABELS: Record<Rol, string> = {
  admin: 'Beheerder',
  bestuur: 'Bestuur',
  lezer: 'Lezer',
}

/** De enige plek waar staat wie wat mag. Een nieuwe module voegt hier zijn rechten toe. */
const RECHTEN = {
  'portaal.lezen': ['admin', 'bestuur', 'lezer'],
  'gebruikers.beheren': ['admin'],
  'actiepunten.schrijven': ['admin', 'bestuur'],
  'actiepunten.toewijzen': ['admin', 'bestuur'],
  'vergaderingen.schrijven': ['admin', 'bestuur'],
  'lijsten.schrijven': ['admin', 'bestuur'],
} as const satisfies Record<string, readonly Rol[]>

export type Recht = keyof typeof RECHTEN

export const isRol = (waarde: unknown): waarde is Rol => ROLLEN.includes(waarde as Rol)

export const mag = (rol: Rol, recht: Recht): boolean =>
  (RECHTEN[recht] as readonly Rol[]).includes(rol)

export const vereist = (recht: Recht) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const gebruiker = c.get('gebruiker')
    if (!gebruiker || !mag(gebruiker.rol, recht))
      throw new HTTPException(403, { message: 'Je hebt geen rechten voor deze pagina of actie.' })
    await next()
  })
