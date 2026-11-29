/**
 * Fabrique du module M2 (rapports périodiques et signaux) pour `assembleApi`.
 *
 * Plateforme : services de M0 injectés par `CORE_SERVICE_TOKENS` (facultatifs à l'injection : un
 * service absent lève `INVALID_STATE` `m2.errors.platform_service_missing` à l'usage, jamais un
 * montage partiel silencieux au démarrage) ; dépôt PostgreSQL `m2_*` et transactions Prisma.
 * Ports vers M1 (API agrégée) et M3 (synthèse de période) : clients HTTP de leurs API publiques
 * (`M2_M1_BASE_URL`, `M2_M3_BASE_URL`, par défaut l'API elle-même) ; M6 : `POST /api/v1/m6/submissions`.
 *
 * Non monté (avertissement) si les services de plateforme ne le sont pas.
 *
 * @packageDocumentation
 */
import { BiovigilError, CORE_SERVICE_TOKENS, type Clock } from '@biovigil/contracts';
import { M2_MANIFEST, M2_ROUTES } from '@biovigil/contracts/m2';
import { HttpM1AggregateClient } from '../m2-safety/adapters/m1/m1-client.js';
import { HttpM3LiteratureClient } from '../m2-safety/adapters/m3/m3-client.js';
import { HttpM6SubmissionClient } from '../m2-safety/adapters/m6/m6-client.js';
import type { M2Platform } from '../m2-safety/common/platform.js';
import { PrismaM2Transactions } from '../m2-safety/common/prisma-transactions.js';
import { M2SafetyModule } from '../m2-safety/m2-safety.module.js';
import { PrismaM2Store } from '../m2-safety/store/prisma-store.js';
import type { BusinessModuleFactory } from './index.js';

type Scoped<T> = T & { forModule?(m: 'm2'): T };

/** Service absent : erreur explicite à l'usage. */
function missing<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get: () => () => {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.platform_service_missing', {
        service: name,
      });
    },
  });
}

const SYSTEM_CLOCK: Clock = { now: () => new Date() } as Clock;

const PLATFORM_TOKENS = [
  CORE_SERVICE_TOKENS.audit,
  CORE_SERVICE_TOKENS.events,
  CORE_SERVICE_TOKENS.authz,
  CORE_SERVICE_TOKENS.esign,
  CORE_SERVICE_TOKENS.deadlines,
  CORE_SERVICE_TOKENS.tasks,
  CORE_SERVICE_TOKENS.storage,
  CORE_SERVICE_TOKENS.documents,
  CORE_SERVICE_TOKENS.settings,
  CORE_SERVICE_TOKENS.clock,
] as const;

/** Fabrique du module M2. */
export const m2Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M2 non monté : services de plateforme (audit, bus, stockage) absents.');
    return undefined;
  }
  const transactions = new PrismaM2Transactions(ctx.db);
  // API de M1 et M3 (lecture par l'API publique, jamais par la base) ; sans URL, la compilation
  // est refusée explicitement (`m2.errors.m1_not_connected`).
  const apiUrl = ctx.env['M2_INTERNAL_API_URL'];
  const serviceToken = ctx.env['M2_SERVICE_TOKEN'];
  const headers = () =>
    serviceToken ? { authorization: `Bearer ${serviceToken}` } : ({} as Record<string, string>);
  if (!apiUrl) ctx.warn('M2 : M2_INTERNAL_API_URL absent, compilation des RSA indisponible.');
  return {
    manifest: M2_MANIFEST,
    routes: M2_ROUTES,
    nestModule: M2SafetyModule.forRoot({
      store: new PrismaM2Store(ctx.db),
      ...(apiUrl
        ? {
            deps: {
              m1: new HttpM1AggregateClient({ baseUrl: apiUrl, headers }),
              m3: new HttpM3LiteratureClient({ baseUrl: apiUrl, headers }),
              m6: new HttpM6SubmissionClient({ baseUrl: apiUrl, headers }),
            },
          }
        : {}),
      platform: {
        inject: PLATFORM_TOKENS.map((token) => ({ token, optional: true })),
        useFactory: ((...deps: unknown[]): M2Platform => {
          const [
            audit,
            events,
            authz,
            esign,
            deadlines,
            tasks,
            storage,
            documents,
            settings,
            clock,
          ] = deps as [
            M2Platform['audit'] | undefined,
            Scoped<M2Platform['events']> | undefined,
            M2Platform['authz'] | undefined,
            M2Platform['esign'] | undefined,
            Scoped<M2Platform['deadlines']> | undefined,
            M2Platform['tasks'] | undefined,
            M2Platform['storage'] | undefined,
            M2Platform['documents'] | undefined,
            M2Platform['settings'] | undefined,
            Clock | undefined,
          ];
          return {
            clock: clock ?? SYSTEM_CLOCK,
            transactions,
            audit: audit ?? missing('audit'),
            events: events?.forModule?.('m2') ?? events ?? missing('events'),
            authz: authz ?? missing('authz'),
            esign: esign ?? missing('esign'),
            deadlines: deadlines?.forModule?.('m2') ?? deadlines ?? missing('deadlines'),
            tasks: tasks ?? missing('tasks'),
            storage: storage ?? missing('storage'),
            documents: documents ?? missing('documents'),
            settings: settings ?? missing('settings'),
          };
        }) as never,
      },
    }),
  };
};
