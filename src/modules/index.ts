import type { Module } from '../core/module.ts'
import { actiepunten } from './actiepunten/routes.tsx'
import { dashboard } from './dashboard/routes.tsx'
import { gebruikers } from './gebruikers/routes.tsx'

/** Volgorde bepaalt de volgorde in het menu. */
export const modules: Module[] = [dashboard, actiepunten, gebruikers]
