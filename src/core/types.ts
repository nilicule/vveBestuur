import type { Recht, Rol } from './permissies.ts'

export type Gebruiker = { id: number; email: string; naam: string; rol: Rol }
export type MenuItem = { label: string; href: string; recht: Recht }

export type AppEnv = {
  Bindings: Env
  Variables: { gebruiker?: Gebruiker; menu: MenuItem[] }
}
