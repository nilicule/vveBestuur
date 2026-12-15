import type { Module } from '../core/module.ts'
import { actiepunten } from './actiepunten/routes.tsx'
import { dashboard } from './dashboard/routes.tsx'
import { alv, besluiten } from './lijsten/eenvoudig.tsx'
import { overig } from './lijsten/overig.tsx'
import { gebruikers } from './gebruikers/routes.tsx'
import { vergaderingen } from './vergaderingen/routes.tsx'
import { zoeken } from './zoeken/routes.tsx'

/** Volgorde bepaalt de volgorde in het menu. */
export const modules: Module[] = [dashboard, actiepunten, vergaderingen, besluiten, alv, overig, zoeken, gebruikers]
