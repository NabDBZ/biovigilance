/**
 * Montage de M6 (soumissions) dans l'API réelle : services du socle par les jetons globaux
 * (décision 2026-11-29b), dépôt PostgreSQL (`PrismaM6Store`), lecture des versions de documents
 * par le dépôt documentaire de M0, bac à sable CVP (simulateur local) si configuré hors
 * production, et **processeur de la file des transmissions** hébergé par l'API (balayage
 * périodique : `listDispatchable` puis `dispatch`, une seule transmission en vol par dossier).
 *
 * Variables (aucune obligatoire) : `M6_SANDBOX_CVP_URL` (boucle locale seulement),
 * `M6_SANDBOX_AS2_CERT`, `M6_SANDBOX_AS2_KEY` (identité AS2 de bac à sable de BioVigil),
 * `M6_SANDBOX_PARTNER_CERT` (certificat du simulateur), `M6_ORGANIZATION_ID` (organisation de
 * Biomed pour le profil), `M6_DISPATCH_EVERY_MS` (défaut 2000 ;
 * `0` : processeur arrêté).
 *
 * @packageDocumentation
 */
import { readFileSync } from 'node:fs';
import {
  Inject,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type Clock,
  type EsignService,
  type HolidayProvider,
  type ModuleCode,
  type ObjectStore,
  type RequestContext,
  type SettingsService,
  type TaskService,
  type UUID,
} from '@biovigil/contracts';
import { M6_ROUTES } from '@biovigil/contracts/m6';
import { M6_JOB_ROUTES } from '../m6-submissions/jobs/jobs.controller.js';
import type { PrismaEventBus } from '@biovigil/events';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { NodeDevAs2Transport, type As2Transport } from '@biovigil/gateway';
import type { PrismaDeadlineService } from '@biovigil/deadlines';
import { auditSystemContext } from '@biovigil/audit';
import { CORE_HOLIDAYS_TOKEN } from '../m0-core/core.module/platform-tokens.js';
import { DOCUMENT_REPOSITORY } from '../m0-core/documents/tokens.js';
import { M6_MANIFEST } from '../m6-submissions/common/manifest.js';
import type { M6ModuleOptions } from '../m6-submissions/common/options.js';
import {
  NO_QUALIFIED_CONNECTORS,
  type M6DocumentPort,
  type M6Platform,
} from '../m6-submissions/common/platform.js';
import { M6_TOKENS } from '../m6-submissions/common/tokens.js';
import { M6SubmissionsModule } from '../m6-submissions/m6-submissions.module.js';
import { PrismaM6Store } from '../m6-submissions/store/prisma-store.js';
import type { TransmissionService } from '../m6-submissions/transmissions/transmission.service.js';
import type { BusinessModuleFactory } from './index.js';
import { aggregateNestModule, withAggregates } from '../m8-stats/aggregate-host/host.js';
import { M6_AGGREGATE_READERS } from '../m6-submissions/aggregate/readers.js';

/** Contexte système de M6 (travailleur, récepteur AS2). */
export const m6SystemContext = (): RequestContext => auditSystemContext('m6');

/** Lecture d'une version de document par le dépôt documentaire de M0 (lecture contrôlée). */
export function m0DocumentPort(repo: DocumentRepository): M6DocumentPort {
  return {
    async getVersion(ctx, versionId) {
      try {
        const { version, document } = await repo.requireVersion(versionId);
        if (ctx.actor.kind === 'user') await repo.assertRead(ctx, document);
        return await repo.versionView(version);
      } catch {
        return undefined;
      }
    },
  };
}

const PROCESSOR = 'biovigil:m6:TransmissionProcessor';

/** Processeur des transmissions dans l'API (balayage périodique, décision 2026-11-29b). */
export class M6TransmissionProcessorLoop implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    @Inject(M6_TOKENS.transmissions) private readonly transmissions: TransmissionService,
    @Inject(PROCESSOR) private readonly everyMs: number,
  ) {}

  /** Un passage : traite les transmissions en file et les reprises dues. */
  async runOnce(): Promise<number> {
    let n = 0;
    for (const c of await this.transmissions.listDispatchable()) {
      await this.transmissions.dispatch(c.transmissionId).catch(() => undefined);
      n++;
    }
    return n;
  }

  onModuleInit(): void {
    if (this.everyMs <= 0) return;
    const tick = () => {
      this.running = this.runOnce()
        .then(() => undefined)
        .catch(() => undefined);
      void this.running.finally(() => {
        if (this.timer) this.timer = setTimeout(tick, this.everyMs);
      });
    };
    this.timer = setTimeout(tick, this.everyMs);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    await this.running;
  }
}

/** Options de M6 lues de l'environnement (bac à sable : jamais en production). */
export function m6OptionsFromEnv(env: Record<string, string | undefined>): {
  options: M6ModuleOptions;
  transport?: As2Transport;
} {
  const org = env.M6_ORGANIZATION_ID ? { organizationId: env.M6_ORGANIZATION_ID } : {};
  const url = env.M6_SANDBOX_CVP_URL;
  if (!url || env.NODE_ENV === 'production') return { options: { ...org } };
  const options: M6ModuleOptions = {
    ...org,
    sandbox: {
      enabled: true,
      endpoints: { CVP_AS2: { url, as2From: 'BIOMED-SYNTH', as2To: 'HC-CVP-SIM' } },
    },
  };
  const certPath = env.M6_SANDBOX_AS2_CERT;
  const keyPath = env.M6_SANDBOX_AS2_KEY;
  const partnerPath = env.M6_SANDBOX_PARTNER_CERT;
  if (!certPath || !keyPath || !partnerPath) return { options };
  const transport = new NodeDevAs2Transport({
    as2Id: 'BIOMED-SYNTH',
    identity: { certPem: readFileSync(certPath, 'utf8'), keyPem: readFileSync(keyPath, 'utf8') },
    partners: { 'HC-CVP-SIM': readFileSync(partnerPath, 'utf8') },
  });
  return { options, transport };
}

/** Module Nest de montage de M6. */
@Module({})
export class M6MountModule {
  static forRoot(input: {
    store: PrismaM6Store;
    options: M6ModuleOptions;
    transport?: As2Transport;
    dispatchEveryMs: number;
  }): DynamicModule {
    const m6 = M6SubmissionsModule.forRoot({
      platform: {
        inject: [
          CORE_SERVICE_TOKENS.clock,
          CORE_SERVICE_TOKENS.transactions,
          CORE_SERVICE_TOKENS.audit,
          CORE_SERVICE_TOKENS.events,
          CORE_SERVICE_TOKENS.authz,
          CORE_SERVICE_TOKENS.esign,
          CORE_SERVICE_TOKENS.tasks,
          CORE_SERVICE_TOKENS.storage,
          CORE_SERVICE_TOKENS.settings,
          CORE_HOLIDAYS_TOKEN,
          DOCUMENT_REPOSITORY,
          CORE_SERVICE_TOKENS.deadlines,
        ],
        useFactory: ((
          clock: Clock,
          transactions: M6Platform['transactions'],
          audit: AuditService,
          events: PrismaEventBus,
          authz: AuthzService,
          esign: EsignService,
          tasks: TaskService,
          storage: ObjectStore,
          settings: SettingsService,
          holidays: HolidayProvider,
          documents: DocumentRepository,
          deadlines: PrismaDeadlineService,
        ): M6Platform => ({
          clock,
          transactions,
          audit,
          events: events.forModule('m6' as ModuleCode),
          authz,
          esign,
          tasks,
          storage,
          settings,
          holidays,
          documents: m0DocumentPort(documents),
          deadlines: {
            get: (_ctx, id) => deadlineById(deadlines, id),
            // Preuve du jour 0 exigée par le moteur : note sans PII par défaut (pile réelle,
            // INT-FINAL ; même principe que M2, M4 et M7).
            schedule: (ctx, input) =>
              deadlines.schedule('m6' as ModuleCode, ctx, {
                ...input,
                day0Evidence: input.day0Evidence ?? {
                  note: `${input.rule} : jour 0 = ${input.day0At ?? input.day0} (${input.entity.type} ${input.entity.id})`,
                },
              }),
            markMet: (ctx, id, evidence) =>
              deadlines.markMet('m6' as ModuleCode, ctx, id, evidence),
            listForEntity: (entity) => deadlines.listForEntity(entity),
          },
          qualifications: NO_QUALIFIED_CONNECTORS,
        })) as never,
      },
      store: input.store,
      options: input.options,
      ...(input.transport ? { transport: input.transport } : {}),
      systemContext: m6SystemContext,
    });
    return {
      module: M6MountModule,
      imports: [m6],
      providers: [
        { provide: PROCESSOR, useValue: input.dispatchEveryMs },
        M6TransmissionProcessorLoop,
      ],
      exports: [m6],
    };
  }
}

/** Lecture directe d'une échéance par son identifiant (privilèges de M6, sans PII). */
async function deadlineById(deadlines: PrismaDeadlineService, id: UUID) {
  const ctx: RequestContext = {
    ...m6SystemContext(),
    actor: {
      kind: 'service',
      id: m6SystemContext().actor.id,
      roles: ['svc_m6_system'],
      permissions: new Set(['core.deadline.read']),
    },
  };
  return deadlines.get(ctx, id).catch(() => undefined);
}

/** Fabrique du registre des modules métier. */
export const m6Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M6 non monté : services de plateforme absents');
    return undefined;
  }
  const { options, transport } = m6OptionsFromEnv(ctx.env);
  const every = Number(ctx.env.M6_DISPATCH_EVERY_MS ?? 2000);
  return {
    manifest: M6_MANIFEST,
    routes: [...M6_ROUTES, ...M6_JOB_ROUTES],
    nestModule: withAggregates(
      M6MountModule.forRoot({
        store: new PrismaM6Store(ctx.db),
        options,
        ...(transport ? { transport } : {}),
        dispatchEveryMs: Number.isFinite(every) ? every : 2000,
      }),
      aggregateNestModule({ module: 'm6', db: ctx.db, readers: M6_AGGREGATE_READERS }),
    ),
  };
};
