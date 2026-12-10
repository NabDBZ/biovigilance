/**
 * Fabrique du module M7 (qualité, validation, Loi 25) pour l'assemblage de l'API.
 *
 * Exige les services de plateforme de M0 (audit, bus, autorisation, esign) : sans eux, le module
 * n'est pas monté (avertissement), jamais partiellement. Le dépôt est PostgreSQL
 * (`PrismaM7Store`). Lecture des versions de documents : `DocumentService.getVersion` de M0
 * (DECISIONS_2026-11-29b) ; sans service documentaire monté, le port répond « inconnu », ce qui
 * refuse toute signature de VSR (valeur prudente : la barrière de déploiement reste fermée).
 * File des tâches planifiées (`m7-jobs`) hébergée par l'API : `m7-quality/jobs/host.ts`.
 *
 * @packageDocumentation
 */
import { BiovigilError, CORE_SERVICE_TOKENS, type TxClient, type UUID } from '@biovigil/contracts';
import type {
  AuditService,
  AuthzService,
  Clock,
  DeadlineService,
  DocumentService,
  EsignService,
  PiiCrypto,
  EventBus,
  SettingsService,
} from '@biovigil/contracts';
import { M7_ROUTES } from '@biovigil/contracts/m7';
import { Inject, Module, type DynamicModule, type OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { connectionFromUrl, createQueueDriver } from '@biovigil/events';
import { M7_API_MANIFEST } from '../m7-quality/common/manifest.js';
import type { M7Platform, M7TransactionRunner } from '../m7-quality/common/platform.js';
import { M7QualityModule } from '../m7-quality/m7-quality.module.js';
import { PrismaM7Store } from '../m7-quality/store/prisma-store.js';
import { M7JobsHostModule } from '../m7-quality/jobs/host.js';
import type { BusinessModuleContext, BusinessModuleFactory } from './index.js';
import { aggregateNestModule, withAggregates } from '../m8-stats/aggregate-host/host.js';
import {
  M7_AGGREGATE_READERS,
  type GvpSource,
  type M7AggregateDb,
} from '../m7-quality/aggregate/readers.js';
import { M7_TOKENS } from '../m7-quality/common/tokens.js';
import {
  registerM7SigningRules,
  type M7SigningRuleRegistry,
} from '../m7-quality/common/signing-rules.js';
import type { PrismaClient } from '@prisma/client';

/** Compte de service synthétique des tâches de M7 (`seed/synthetic-cross`). */
const SYNTH_M7_SERVICE_ACCOUNT = '019acb00-0000-7000-9000-00000000a7c7';

/** Fabrique de M7. */
export const m7Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M7 non monté : services de plateforme (audit, bus, esign) indisponibles');
    return undefined;
  }
  const t = CORE_SERVICE_TOKENS;
  const db = ctx.db;
  const clock: Clock = { now: () => new Date() };
  const transactions: M7TransactionRunner = {
    run: (rctx, fn) =>
      db.$transaction((tx) => fn({ ...rctx, tx: tx as unknown as TxClient }), { timeout: 30_000 }),
  };
  /** Sans esign monté : toute signature est refusée (VSR, qualification). */
  const noEsign = new Proxy({} as EsignService, {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.esign_unavailable');
    },
  });
  /** Sans moteur d'échéances : toute écriture qui planifie une échéance est refusée (prudent). */
  const noDeadlines = new Proxy({} as DeadlineService, {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.deadlines_unavailable');
    },
  });
  const noPii = new Proxy({} as PiiCrypto, {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.pii_unavailable');
    },
  });
  const noSessions = new Proxy({} as M7Platform['inspectionSessions'], {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm7.errors.session_delegation_failed');
    },
  });
  return {
    manifest: M7_API_MANIFEST,
    routes: M7_ROUTES,
    nestModule: withSigningRules(
      withM7Aggregates(
        db,
        withJobsHost(
          ctx,
          M7QualityModule.forRoot({
            store: new PrismaM7Store(db),
            platform: {
              inject: [
                t.audit,
                t.events,
                t.authz,
                { token: t.esign, optional: true },
                { token: t.settings, optional: true },
                { token: t.documents, optional: true },
                { token: t.deadlines, optional: true },
                { token: t.pii, optional: true },
              ] as unknown as string[],
              useFactory: ((
                audit: AuditService,
                events: EventBus,
                authz: AuthzService,
                esign: EsignService | undefined,
                settings: SettingsService | undefined,
                documents: DocumentService | undefined,
                deadlines: DeadlineService | undefined,
                pii: PiiCrypto | undefined,
              ): M7Platform => ({
                clock,
                transactions,
                audit,
                events,
                authz,
                esign: esign ?? noEsign,
                deadlines: deadlines
                  ? ((deadlines as { forModule?: (m: 'm7') => DeadlineService }).forModule?.(
                      'm7',
                    ) ?? deadlines)
                  : noDeadlines,
                settings: settings ?? { flag: async () => true },
                /** Sans chiffrement de M0 : aucun champ PII n'est écrit (incidents refusés). */
                pii: pii ?? noPii,
                /**
                 * Sessions d'inspection de M0 (INT-08) : aucun service n'est encore exposé par M0 aux
                 * modules ; l'ouverture est refusée (prudent) jusqu'à la demande
                 * `2026-11-29-m7-sessions-inspection`.
                 */
                inspectionSessions: noSessions,
                directory: {
                  /** Rôles attribués et en vigueur (M0) ; demande `2026-11-29-m7-annuaire-roles`. */
                  usersWithRole: async (role) => {
                    const now = new Date();
                    const rows = await db.userRoleAssignment.findMany({
                      where: {
                        roleCode: role,
                        revokedAt: null,
                        validFrom: { lte: now },
                        OR: [{ validTo: null }, { validTo: { gt: now } }],
                        user: { status: 'active' },
                      },
                      select: { userId: true },
                    });
                    return [...new Set(rows.map((r) => r.userId as UUID))];
                  },
                },
                documents: {
                  getVersion: async (rctx, id) => {
                    if (!documents) return undefined;
                    try {
                      return await documents.getVersion(rctx, id);
                    } catch (e) {
                      if (e instanceof BiovigilError && e.code === 'NOT_FOUND') return undefined;
                      throw e;
                    }
                  },
                },
              })) as (...deps: never[]) => M7Platform,
            },
          }),
        ),
      ),
    ),
  };
};

/**
 * File des tâches de M7 hébergée par l'API (décision 2026-11-29b) si Redis est configuré, hors
 * tests ; `M7_JOBS=off` l'arrête. Compte de service : `M7_SERVICE_ACCOUNT_ID` (défaut : compte
 * synthétique `svc_m7_quality` du jeu `synthetic-cross`).
 */
function withJobsHost(ctx: BusinessModuleContext, quality: DynamicModule): DynamicModule {
  const redisUrl = ctx.config?.REDIS_URL ?? ctx.env.REDIS_URL;
  if (!redisUrl || ctx.env.M7_JOBS === 'off' || ctx.env.NODE_ENV === 'test') {
    if (!redisUrl && ctx.env.NODE_ENV !== 'test') {
      ctx.warn('M7 : REDIS_URL absent ; tâches planifiées (m7-jobs) non hébergées');
    }
    return quality;
  }
  return M7JobsHostModule.forRoot(quality, {
    driver: createQueueDriver(connectionFromUrl(redisUrl)),
    serviceAccountId: ctx.env.M7_SERVICE_ACCOUNT_ID ?? SYNTH_M7_SERVICE_ACCOUNT,
    ...(ctx.env.M7_JOBS_QUEUE_NAME ? { queueName: ctx.env.M7_JOBS_QUEUE_NAME } : {}),
    onError: (e) =>
      process.stderr.write(
        `[m7] tâche m7-jobs en échec : ${e instanceof Error ? e.message.slice(0, 200) : 'erreur'}\n`,
      ),
  });
}

/** Monte l'API d'agrégats de M7 (`/api/v1/m7/aggregate/...`) à côté du module qualité. */
function withM7Aggregates(prisma: PrismaClient, quality: DynamicModule): DynamicModule {
  return withAggregates(
    quality,
    aggregateNestModule<M7AggregateDb>({
      module: 'm7',
      imports: [quality],
      db: {
        inject: [M7_TOKENS.dashboards],
        useFactory: ((gvp: GvpSource) => ({ prisma, gvp })) as (...deps: never[]) => M7AggregateDb,
      },
      readers: M7_AGGREGATE_READERS,
    }),
  );
}

/**
 * Déclare les règles de signature des instantanés de M7 (`M7_SIGNING_RULES`) au registre de
 * `@biovigil/esign` à l'initialisation, comme M1 à M5 : sans elles, tout défi de M7 est refusé
 * (`esign.errors.no_signing_rule`).
 */
class M7MountInit implements OnModuleInit {
  constructor(@Inject(ModuleRef) private readonly moduleRef: ModuleRef) {}

  onModuleInit(): void {
    let esign: { rules?: M7SigningRuleRegistry } | undefined;
    try {
      esign = this.moduleRef.get(CORE_SERVICE_TOKENS.esign, { strict: false });
    } catch {
      esign = undefined;
    }
    registerM7SigningRules(esign?.rules);
  }
}

/** Module de montage de M7 (règles de signature). */
@Module({})
class M7MountModule {}

/** Ajoute l'initialisation du montage (règles de signature) autour du module qualité. */
function withSigningRules(quality: DynamicModule): DynamicModule {
  return {
    module: M7MountModule,
    imports: [quality],
    providers: [M7MountInit],
  };
}
