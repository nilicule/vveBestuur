import type { Hono } from 'hono'
import type { AppEnv, MenuItem } from './types.ts'

/** Een module is een map met eigen routes; registreren gebeurt in src/modules/index.ts. */
export type Module = { pad: string; routes: Hono<AppEnv>; menu?: MenuItem[] }
