/**
 * Indicateurs de l'AQ de l'accueil : `GET /api/v1/m0/qa-indicators` (`core.audit.read`).
 *
 * Sources réelles, sans table ajoutée :
 * - dernière vérification de la chaîne (M0-22) : dernier événement d'audit `verify_chain`
 *   (`metadata.ok`) ; il est écrit par `POST /audit-chain/verify` et par la tâche quotidienne ;
 * - dernier test de restauration (M0-52) : dernier enregistrement `m7_backup_restore_test`
 *   (`performed_at`, `integrity_ok`), alimenté par `onSuccess` du test de restauration ;
 * - items d'import en attente de revue (M0-39) : items au statut `needs_review`.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Module, type DynamicModule } from '@nestjs/common';
import { m0Api } from '@biovigil/contracts';
import { RequirePermission } from '@biovigil/identity/guard';
import type { PrismaClient } from '@prisma/client';
import type { z } from 'zod';

const QA_DB = 'biovigil:api:QaIndicatorsDb';

/** Sous-ensemble de Prisma lu par l'indicateur (remplaçable en test). */
export type QaIndicatorsDb = {
  auditEvent: {
    findFirst(args: {
      where: { action: string };
      orderBy: { seq: 'desc' };
      select: { at: true; metadata: true };
    }): Promise<{ at: Date; metadata: unknown } | null>;
  };
  m7BackupRestoreTest: {
    findFirst(args: {
      orderBy: { performedAt: 'desc' };
      select: { performedAt: true; integrityOk: true };
    }): Promise<{ performedAt: Date; integrityOk: boolean } | null>;
  };
  importItem: {
    count(args: { where: { status: 'needs_review' } }): Promise<number>;
  };
};

/** Calcule les indicateurs. */
export async function computeQaIndicators(
  db: QaIndicatorsDb,
): Promise<z.infer<typeof m0Api.qaIndicatorsSchema>> {
  const [chain, restore, pending] = await Promise.all([
    db.auditEvent.findFirst({
      where: { action: 'verify_chain' },
      orderBy: { seq: 'desc' },
      select: { at: true, metadata: true },
    }),
    db.m7BackupRestoreTest.findFirst({
      orderBy: { performedAt: 'desc' },
      select: { performedAt: true, integrityOk: true },
    }),
    db.importItem.count({ where: { status: 'needs_review' } }),
  ]);
  const chainOk = (chain?.metadata as { ok?: unknown } | null | undefined)?.ok === true;
  return m0Api.qaIndicatorsSchema.parse({
    lastChainVerification: chain ? { at: chain.at.toISOString(), ok: chainOk } : null,
    lastRestoreTest: restore
      ? { at: restore.performedAt.toISOString(), ok: restore.integrityOk }
      : null,
    pendingImportItems: pending,
  });
}

/** Contrôleur des indicateurs de l'AQ. */
@Controller('api/v1/m0')
export class QaIndicatorsController {
  constructor(@Inject(QA_DB) private readonly db: QaIndicatorsDb) {}

  @Get('qa-indicators')
  @RequirePermission('core.audit.read')
  async get() {
    return computeQaIndicators(this.db);
  }
}

/** Module Nest des indicateurs de l'AQ. */
@Module({})
export class QaIndicatorsModule {
  static forRoot(db: PrismaClient): DynamicModule {
    return {
      module: QaIndicatorsModule,
      controllers: [QaIndicatorsController],
      providers: [{ provide: QA_DB, useValue: db as unknown as QaIndicatorsDb }],
    };
  }
}
