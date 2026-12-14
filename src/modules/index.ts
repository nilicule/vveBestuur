import type { Module } from '../core/module.ts'
import { dashboard } from './dashboard/routes.tsx'
import { gebruikers } from './gebruikers/routes.tsx'

/** Volgorde bepaalt de volgorde in het menu. */
export const modules: Module[] = [dashboard, gebruikers]
