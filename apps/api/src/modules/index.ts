/**
 * Registre des modules métier montés par `assembleApi` (M1 à M8).
 *
 * Règle d'intégration (orchestrateur) : chaque module livre `apps/api/src/modules/m<n>.ts`, qui
 * exporte une fabrique `BusinessModuleFactory`, et ajoute **une ligne** à `BUSINESS_MODULES`
 * ci-dessous. Aucun module ne modifie `main.ts`, `app.module.ts` ni `m0-core/platform/**`.
 * Une fabrique renvoie `undefined` si sa configuration manque (le module n'est alors pas monté,
 * avec un avertissement) : jamais de montage partiel silencieux.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { ApiModuleRegistration } from '../app.module.js';
import type { ApiConfig } from '../m0-core/core.module/index.js';
import { m1Module } from './m1.js';
import { m2Module } from './m2.js';
import { m3Module } from './m3.js';
import { m4Module } from './m4.js';
import { m5Module } from './m5.js';
import { m6Module } from './m6.js';
import { m7Module } from './m7.js';
import { m8Module } from './m8.js';

/** Ce que l'assemblage fournit à une fabrique de module. */
export interface BusinessModuleContext {
  config: ApiConfig;
  env: Record<string, string | undefined>;
  db: PrismaClient;
  redis?: Redis;
  /** Vrai si les services de plateforme (audit, bus, stockage) sont montés. */
  platformMounted: boolean;
  warn(message: string): void;
}

/** Fabrique d'un module métier. */
export type BusinessModuleFactory = (
  ctx: BusinessModuleContext,
) => ApiModuleRegistration | undefined;

/** Modules métier montés, dans l'ordre. Une ligne par module. */
export const BUSINESS_MODULES: readonly BusinessModuleFactory[] = [
  // Une ligne par module, dans l'ordre M1 → M8 (évite les conflits de fusion).
  m1Module,
  m2Module,
  m3Module,
  m4Module,
  m5Module,
  m6Module,
  m7Module,
  m8Module,
];

/** Construit les enregistrements des modules métier. */
export function businessModules(ctx: BusinessModuleContext): ApiModuleRegistration[] {
  const out: ApiModuleRegistration[] = [];
  for (const factory of BUSINESS_MODULES) {
    const reg = factory(ctx);
    if (reg) out.push(reg);
  }
  return out;
}
