/**
 * Fabrique du module M4 pour la coquille (`BUSINESS_MODULES`). Monte `M4RecallsModule` avec :
 * services de plateforme de M0 (`CORE_SERVICE_TOKENS` : audit, bus, autorisation, PII, esign,
 * échéances, tâches, paramètres), dépôt PostgreSQL générique (`PrismaM4Store`), numérotation
 * `biovigil_number()`, transactions Prisma, soumissions à M6 par `POST /api/v1/m6/submissions`
 * (compte de service, `M4_M6_BASE_URL` + `M4_SERVICE_TOKEN`) en mode paquet.
 *
 * Non monté (avertissement, jamais de montage partiel) si les services de plateforme ne sont pas
 * montés ou si la licence RSD d'installation par défaut (`M4_DEFAULT_FACILITY_LICENCE_ID`,
 * rattachement INT-05) manque. Sans `M4_M6_BASE_URL`, toute soumission est refusée
 * (`INVALID_STATE`) : mode dégradé manuel de M6 (§11.1).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import {
  BiovigilError,
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type DeadlineService,
  type EsignService,
  type EventBus,
  type PiiCrypto,
  type RequestContext,
  type SettingsService,
  type TaskService,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { M4_ADDED_ROUTES, M4_ROUTES } from '@biovigil/contracts/m4';
import { SYSTEM_ACTOR_ID } from '@biovigil/events';
import { M4Flags, type M4FlagSource } from '../m4-recalls/common/flags.js';
import { M4_MANIFEST } from '../m4-recalls/common/manifest.js';
import { SqlM4NumberAllocator } from '../m4-recalls/common/numbering.js';
import type { M4Platform } from '../m4-recalls/common/platform.js';
import { HttpM6SubmissionPort, type M4SubmissionPort } from '../m4-recalls/common/submissions.js';
import { M4RecallsModule } from '../m4-recalls/m4-recalls.module.js';
import { PrismaM4Store } from '../m4-recalls/store/prisma-store.js';
import type { BusinessModuleFactory } from './index.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Contexte système de M4. */
function systemContext(): RequestContext {
  return {
    actor: { kind: 'system', id: SYSTEM_ACTOR_ID, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: `m4:${randomUUID()}`,
  };
}

/** Soumission impossible : M6 non joignable (mode dégradé manuel). */
const UNAVAILABLE_SUBMISSIONS: M4SubmissionPort = {
  request: async () => {
    throw new BiovigilError('INVALID_STATE', 'm4.errors.m6_unavailable');
  },
};

/** Flags approuvés lus par les paramètres de M0 (valeur prudente sinon). */
function flagSource(settings: SettingsService | undefined): M4FlagSource {
  return {
    approvedValue: async (key) => {
      if (!settings) return undefined;
      try {
        return await settings.flag(key);
      } catch {
        return undefined;
      }
    },
  };
}

/** Fabrique de M4. */
export const m4Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M4 non monté : services de plateforme absents');
    return undefined;
  }
  const licence = ctx.env.M4_DEFAULT_FACILITY_LICENCE_ID;
  if (!licence || !UUID_RE.test(licence)) {
    ctx.warn('M4 non monté : M4_DEFAULT_FACILITY_LICENCE_ID (licence RSD d’installation) manquant');
    return undefined;
  }
  const db = ctx.db;
  const base = ctx.env.M4_M6_BASE_URL;
  const token = ctx.env.M4_SERVICE_TOKEN;
  const submissions: M4SubmissionPort =
    base && token ? new HttpM6SubmissionPort(base, async () => token) : UNAVAILABLE_SUBMISSIONS;
  if (submissions === UNAVAILABLE_SUBMISSIONS) {
    ctx.warn('M4 : soumissions à M6 non configurées (mode dégradé manuel)');
  }
  const T = CORE_SERVICE_TOKENS;
  return {
    manifest: M4_MANIFEST,
    routes: [...M4_ROUTES, ...M4_ADDED_ROUTES],
    nestModule: M4RecallsModule.forRoot({
      systemContext,
      platform: {
        inject: [T.audit, T.events, T.authz, T.pii, T.esign, T.deadlines, T.tasks, T.settings],
        useFactory: ((
          audit: AuditService,
          events: EventBus & { forModule?: (m: 'm4') => EventBus },
          authz: AuthzService,
          pii: PiiCrypto,
          esign: EsignService,
          deadlines: DeadlineService & { forModule?: (m: 'm4') => DeadlineService },
          tasks: TaskService,
          settings: SettingsService,
        ): M4Platform => ({
          clock: { now: () => new Date() },
          transactions: {
            run: (rctx, fn) =>
              db.$transaction((tx) => fn({ ...rctx, tx: tx as unknown as TxClient })),
          },
          audit,
          events: events.forModule ? events.forModule('m4') : events,
          authz,
          pii,
          esign,
          deadlines: deadlines.forModule ? deadlines.forModule('m4') : deadlines,
          tasks,
          flags: new M4Flags(flagSource(settings)),
          submissions,
          options: { defaultFacilityLicenceId: licence as UUID },
        })) as never,
      },
      store: new PrismaM4Store(db),
      numbers: new SqlM4NumberAllocator((tctx) => ({
        query: async <R>(sql: string, params: unknown[]) => ({
          rows: (await (tctx.tx as unknown as typeof db).$queryRawUnsafe(sql, ...params)) as R[],
        }),
      })),
    }),
  };
};
