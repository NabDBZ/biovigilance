/**
 * Fabrique du module M4 pour la coquille (`BUSINESS_MODULES`). Monte `M4RecallsModule` avec :
 * services de plateforme de M0 (`CORE_SERVICE_TOKENS` : audit, bus, autorisation, PII, esign,
 * échéances, tâches, paramètres, référentiels), dépôt PostgreSQL générique (`PrismaM4Store`),
 * numérotation `biovigil_number()`, transactions Prisma, règles de signature des instantanés de
 * M4 (`M4_SIGNING_RULES`, déclarées à `@biovigil/esign`) et soumissions à M6 en mode paquet
 * (INT-02, lot M4-25) :
 *
 * - **par l'API réelle** si `M4_M6_BASE_URL` et `M4_SERVICE_TOKEN` (jeton court du compte de
 *   service de M4) sont définis : `POST {M4_M6_BASE_URL}/api/v1/m6/submissions` ;
 * - **en processus** sinon, quand M6 est monté dans la même API : `SubmissionService.request` avec
 *   le contexte du compte de service de M4 (`M4_SERVICE_ACCOUNT_ID` ; hors production, défaut :
 *   `svc_m4_supply` du jeu `seed/synthetic-cross`) ;
 * - sinon refusées (`INVALID_STATE`) : mode dégradé manuel de M6 (§11.1).
 *
 * Référentiels de M0 (lecture par son service, jamais par sa base) : DIN → présentation (imports),
 * substance désignée et teneur en mg d'une présentation, désignations RSD actives d'une personne.
 *
 * Non monté (avertissement, jamais de montage partiel) si les services de plateforme ne sont pas
 * montés ou si la licence RSD d'installation par défaut (`M4_DEFAULT_FACILITY_LICENCE_ID`,
 * rattachement INT-05) manque.
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import { Inject, Module, type DynamicModule, type OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  BiovigilError,
  CORE_SERVICE_TOKENS,
  REGULATORY_ROLES,
  type AuditService,
  type AuthzService,
  type DeadlineService,
  type EsignService,
  type EventBus,
  type PiiCrypto,
  type ObjectStore,
  type ReferentialService,
  type RequestContext,
  type SettingsService,
  type TaskService,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { M4_ADDED_ROUTES, M4_ROUTES } from '@biovigil/contracts/m4';
import { SYSTEM_ACTOR_ID } from '@biovigil/events';
import type { SigningRuleRegistry } from '@biovigil/esign';
import type { PrismaClient } from '@prisma/client';
import { M4Flags, type M4FlagSource } from '../m4-recalls/common/flags.js';
import { M4_MANIFEST } from '../m4-recalls/common/manifest.js';
import { SqlM4NumberAllocator } from '../m4-recalls/common/numbering.js';
import type { M4Platform } from '../m4-recalls/common/platform.js';
import { M4_SIGNING_RULES } from '../m4-recalls/common/signing-rules.js';
import {
  HttpM6SubmissionPort,
  InProcessM6SubmissionPort,
  type M4SubmissionPort,
  type M6SubmissionRequester,
} from '../m4-recalls/common/submissions.js';
import { M4_TOKENS } from '../m4-recalls/common/tokens.js';
import { M4RecallsModule } from '../m4-recalls/m4-recalls.module.js';
import type { M4Services } from '../m4-recalls/services.js';
import { PrismaM4Store } from '../m4-recalls/store/prisma-store.js';
import { M6_TOKENS } from '../m6-submissions/common/tokens.js';
import type { BusinessModuleFactory } from './index.js';
import { aggregateNestModule, withAggregates } from '../m8-stats/aggregate-host/host.js';
import { M4_AGGREGATE_READERS } from '../m4-recalls/aggregate/readers.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Compte de service de M4 du jeu `seed/synthetic-cross` (hors production seulement). */
export const SYNTH_M4_SERVICE_ACCOUNT = '019acb00-0000-7000-9000-00000000a4c4';
/** Rôle propre du compte de service de M4 (M0-15 ; module lu par M6 : `svc_m4_…`). */
export const M4_SERVICE_ROLE = 'svc_m4_supply';

/** Contexte système de M4. */
function systemContext(): RequestContext {
  return {
    actor: { kind: 'system', id: SYSTEM_ACTOR_ID, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: `m4:${randomUUID()}`,
  };
}

/**
 * Contexte du compte de service de M4 pour les demandes à M6 : permissions du rôle
 * `svc_m4_supply` (`m6.submission.request`, `m6.submission.read`, `core.deadline.read` ; décision
 * 2026-11-29-m4-routes-ajoutees §5).
 */
export function m4ServiceContext(accountId: string): RequestContext {
  return {
    actor: {
      kind: 'service',
      id: accountId as UUID,
      roles: [M4_SERVICE_ROLE],
      permissions: new Set(['m6.submission.request', 'm6.submission.read', 'core.deadline.read']),
    },
    locale: 'fr',
    correlationId: `svc:m4:${randomUUID()}`,
  };
}

/** Soumission impossible : M6 non joignable (mode dégradé manuel). */
const UNAVAILABLE_SUBMISSIONS: M4SubmissionPort = {
  request: async () => {
    throw new BiovigilError('INVALID_STATE', 'm4.errors.m4_submission_unavailable', {
      reason: 'M4_SUBMISSION_UNAVAILABLE',
    });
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

/** Classements RSD d'une substance désignée. */
const DESIGNATED = [
  'annex1_narcotic',
  'annex2_part1_controlled',
  'annex2_part3_anabolic',
  'targeted',
];

/** Ports de M4 vers les référentiels de M0 (lecture par son service). */
export function referentialPorts(ref: ReferentialService | undefined) {
  if (!ref) return {};
  return {
    persons: {
      async activeRegulatoryRoles(personId: UUID, at: string): Promise<string[]> {
        const day = at.slice(0, 10);
        const out: string[] = [];
        for (const role of REGULATORY_ROLES) {
          const persons = await ref.listPersonsByRole(role, day as never);
          if (persons.some((p) => p.id === personId)) out.push(role);
        }
        return out;
      },
    },
    products: {
      async designatedSubstanceOf(productPresentationId: UUID) {
        const products = await ref.listProducts({ rsdSchedule: DESIGNATED });
        for (const p of products) {
          const pp = p.presentations.find((x) => x.id === productPresentationId);
          if (!pp) continue;
          const substanceId = p.substanceIds[0];
          if (!substanceId || pp.substanceAmountPerUnitMg === undefined) return undefined;
          return {
            substanceId: substanceId as UUID,
            mgPerUnit: String(pp.substanceAmountPerUnitMg),
          };
        }
        return undefined;
      },
    },
  };
}

/** Services résolus à l'initialisation (M6 est monté après M4 dans `BUSINESS_MODULES`). */
interface LateServices {
  m6?: M6SubmissionRequester;
}

const LATE = 'biovigil:m4:mount:LateServices';

/** Règles de signature de M4, résolution de M6 et des référentiels de M0. */
class M4MountInit implements OnModuleInit {
  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(LATE) private readonly late: LateServices,
    @Inject(M4_TOKENS.services) private readonly services: M4Services,
  ) {}

  onModuleInit(): void {
    const get = <T>(token: string): T | undefined => {
      try {
        return this.moduleRef.get<T>(token, { strict: false });
      } catch {
        return undefined;
      }
    };
    this.late.m6 = get<M6SubmissionRequester>(M6_TOKENS.submissions);
    const esign = get<{ rules?: SigningRuleRegistry }>(CORE_SERVICE_TOKENS.esign);
    for (const rule of M4_SIGNING_RULES) {
      if (
        esign?.rules &&
        !esign.rules.snapshotRule(rule.entityModule, rule.entityType, rule.meaning)
      ) {
        esign.rules.registerSnapshotRule(rule);
      }
    }
    // Codes de concédant → partenaires de M0 (`licensor_supply`) : paramètre approuvé
    // `m4.import.licensor_codes` (objet code → Partner.id) ; absent : code inconnu, rejet prudent.
    const settings = get<SettingsService>(CORE_SERVICE_TOKENS.settings);
    this.services.imports.licensors = {
      partnerIdByCode: async (code) => {
        try {
          const map = await settings?.value('m4.import.licensor_codes');
          const id =
            map && typeof map === 'object' && !Array.isArray(map)
              ? (map as Record<string, unknown>)[code]
              : undefined;
          return typeof id === 'string' && UUID_RE.test(id) ? (id as UUID) : undefined;
        } catch {
          return undefined;
        }
      },
    };
    const referentials = get<ReferentialService>(CORE_SERVICE_TOKENS.referentials);
    if (referentials) {
      this.services.imports.presentations = {
        presentationIdByDin: async (din) =>
          ((await referentials.findPresentationByDin(din))?.id as UUID | undefined) ?? undefined,
      };
    }
  }
}

/** Port des soumissions : API réelle, en processus, ou indisponible. */
export function submissionPort(
  env: Record<string, string | undefined>,
  late: LateServices,
  warn: (m: string) => void,
): M4SubmissionPort {
  const base = env.M4_M6_BASE_URL;
  const token = env.M4_SERVICE_TOKEN;
  if (base && token) return new HttpM6SubmissionPort(base, async () => token);
  const account =
    env.M4_SERVICE_ACCOUNT_ID ??
    (env.NODE_ENV === 'production' ? undefined : SYNTH_M4_SERVICE_ACCOUNT);
  if (!account || !UUID_RE.test(account)) {
    warn('M4 : soumissions à M6 non configurées (mode dégradé manuel)');
    return UNAVAILABLE_SUBMISSIONS;
  }
  return {
    request: (body) => {
      if (!late.m6) return UNAVAILABLE_SUBMISSIONS.request(body);
      return new InProcessM6SubmissionPort(late.m6, () => m4ServiceContext(account)).request(body);
    },
  };
}

/** Module Nest de montage de M4. */
@Module({})
export class M4MountModule {
  static forRoot(input: {
    db: PrismaClient;
    licence: UUID;
    submissions: M4SubmissionPort;
    late: LateServices;
  }): DynamicModule {
    const { db, licence, submissions } = input;
    const T = CORE_SERVICE_TOKENS;
    const m4 = M4RecallsModule.forRoot({
      systemContext,
      platform: {
        inject: [
          T.audit,
          T.events,
          T.authz,
          T.pii,
          T.esign,
          T.deadlines,
          T.tasks,
          T.settings,
          T.referentials,
          T.storage,
        ],
        useFactory: ((
          audit: AuditService,
          events: EventBus & { forModule?: (m: 'm4') => EventBus },
          authz: AuthzService,
          pii: PiiCrypto,
          esign: EsignService,
          deadlines: DeadlineService & { forModule?: (m: 'm4') => DeadlineService },
          tasks: TaskService,
          settings: SettingsService,
          referentials: ReferentialService,
          storage: ObjectStore | undefined,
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
          options: { defaultFacilityLicenceId: licence },
          ...referentialPorts(referentials),
          ...(storage ? { storage } : {}),
        })) as never,
      },
      store: new PrismaM4Store(db),
      numbers: new SqlM4NumberAllocator((tctx) => ({
        query: async <R>(sql: string, params: unknown[]) => ({
          rows: (await (tctx.tx as unknown as typeof db).$queryRawUnsafe(sql, ...params)) as R[],
        }),
      })),
    });
    return {
      module: M4MountModule,
      imports: [m4],
      providers: [{ provide: LATE, useValue: input.late }, M4MountInit],
    };
  }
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
  const late: LateServices = {};
  return {
    manifest: M4_MANIFEST,
    routes: [...M4_ROUTES, ...M4_ADDED_ROUTES],
    nestModule: withAggregates(
      M4MountModule.forRoot({
        db: ctx.db,
        licence: licence as UUID,
        submissions: submissionPort(ctx.env, late, (m) => ctx.warn(m)),
        late,
      }),
      aggregateNestModule({ module: 'm4', db: ctx.db, readers: M4_AGGREGATE_READERS }),
    ),
  };
};
