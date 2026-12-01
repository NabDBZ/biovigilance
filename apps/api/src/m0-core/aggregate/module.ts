/**
 * Module Nest de l'API d'agrégats de M0 (`/api/v1/m0/aggregate/...`), monté par la fabrique de
 * M8 (`apps/api/src/modules/m8.ts`) : M0 n'a pas de fabrique de module métier.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { DynamicModule } from '@nestjs/common';
import { aggregateNestModule } from '../../m8-stats/aggregate-host/host.js';
import { M0_AGGREGATE_READERS } from './readers.js';

/** Module d'agrégats de M0 (permission technique `core.aggregate.read`). */
export function m0AggregateModule(db: PrismaClient): DynamicModule {
  return aggregateNestModule({ module: 'm0', db, readers: M0_AGGREGATE_READERS });
}
