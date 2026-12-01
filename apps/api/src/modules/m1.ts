/**
 * Montage de M1 (cas individuels) dans l'API réelle : services du socle par les jetons globaux
 * (décision 2026-11-29b), dépôts PostgreSQL (`icsr_*`, `meddra_*`, messages et ACK),
 * numérotation SQL, dépôt du XML E2B dans le dépôt documentaire de M0 (fichier WORM + document
 * téléversé, rendition « original »), appel de M6 en processus par le compte de service
 * `svc_m1_icsr` (même contrat que `POST /api/v1/m6/submissions`, INT-02), lecture des ACK par M6
 * (`acks/{id}/content`) et abonnements de M1 sur le bus (consommateurs hébergés par l'API).
 *
 * Variables : `M1_BIOMED_ORGANIZATION_ID` (défaut : organisation Biomed du jeu synthétique),
 * `M1_SERVICE_ACCOUNT_ID` (défaut : compte du jeu `synthetic-cross`), `M1_E2B_CLASSIFICATION_CODE`
 * (défaut `PV-04-E2B`), `HC_CV_*` (profil Santé Canada de `@biovigil/e2b`). Le canal CVP du bac à
 * sable suit la configuration de M6 (`M6_SANDBOX_CVP_URL`).
 *
 * @packageDocumentation
 */
import { Inject, Module, type DynamicModule, type OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import { type PrismaClient } from '@prisma/client';
import {
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type Clock,
  type DocumentService,
  type ExportService as M0ExportService,
  type NotificationService,
  type TransferGuard,
  type EsignService,
  type IsoInstant,
  type ObjectStore,
  type PiiCrypto,
  type ReferentialService,
  type RequestContext,
  type TaskService,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { M1_MANIFEST, M1_ROUTES } from '@biovigil/contracts/m1';
import type { PrismaDeadlineService } from '@biovigil/deadlines';
import { loadHcProfileConfig, testOnlyXsdProvider, ichXsdProvider } from '@biovigil/e2b';
import type { PrismaEventBus } from '@biovigil/events';
import type { SigningRuleRegistry } from '@biovigil/esign';
import { M1_SIGNING_RULES } from '../m1-icsr/common/signing-rules.js';
import type { M1Platform } from '../m1-icsr/common/platform.js';
import type { IntakeIngestLedger, MailboxReader } from '../m1-icsr/intake/mailbox.js';
import { InMemoryIntakeIngestLedger } from '../m1-icsr/intake/mailbox.js';
import { M1_CONTROLLERS } from '../m1-icsr/m1-icsr.controllers.js';
import {
  M1_CONNECTOR_TOKENS,
  handleConnectorEvent,
} from '../m1-icsr/intake/connectors/connectors.providers.js';
import type { IntakeConnectors } from '../m1-icsr/intake/connectors/connectors.service.js';
import {
  PrismaCvExtractIndex,
  PrismaDuplicateStore,
  PrismaFallbackStore,
  PrismaFollowUpStore,
  PrismaPartnerStore,
} from '../m1-icsr/store/prisma-fin-stores.js';
import type { ExportRenderer } from '../m1-icsr/exports/export.service.js';
import {
  supplyComplaintAdverseEventDetected,
  supplyRsdIncidentDetected,
} from '@biovigil/contracts/m4';
import { regwatchCvExtractLoaded } from '@biovigil/contracts/m5';
import { M1IcsrModule } from '../m1-icsr/m1-icsr.module.js';
import { PrismaMeddraStore } from '../m1-icsr/meddra/prisma-store.js';
import { RepositoryMeddraUsageSource } from '../m1-icsr/meddra/upversion/usage.js';
import { SqlNumberAllocator } from '../m1-icsr/numbering/numbering.js';
import { PrismaIcsrRepository, prismaM1Transactions } from '../m1-icsr/store/prisma-repository.js';
import { PrismaIcsrMessageRepository } from '../m1-icsr/submission/prisma-message-store.js';
import { M1_SUBMISSION_TOKENS } from '../m1-icsr/submission/submission.providers.js';
import type {
  IcsrSubmissionService,
  M1SubmissionDeps,
} from '../m1-icsr/submission/submission.service.js';
import { registerM1SubmissionSubscriptions } from '../m1-icsr/submission/subscriptions.js';
import type { AckService } from '../m6-submissions/acknowledgements/ack.service.js';
import type { CvpChannelService } from '../m6-submissions/cvp/cvp.service.js';
import { M6_TOKENS } from '../m6-submissions/common/tokens.js';
import type { SubmissionService } from '../m6-submissions/submissions/submission.service.js';
import type { BusinessModuleFactory } from './index.js';

/** Organisation Biomed du jeu synthétique (`seed/synthetic`). */
const SYNTH_BIOMED_ORG = '019acb00-0000-7000-8000-000000000101';
/** Compte de service de M1 du jeu `seed/synthetic-cross`. */
const SYNTH_M1_SERVICE_ACCOUNT = '019acb00-0000-7000-9000-00000000a1c1';

/** Contexte du compte de service de M1 (demandes à M6, abonnements). */
export function m1ServiceContext(accountId: string, correlation = 'm1'): RequestContext {
  return {
    actor: {
      kind: 'service',
      id: accountId as UUID,
      roles: ['svc_m1_icsr'],
      permissions: new Set([
        'm6.submission.request',
        'm6.submission.read',
        'm6.package.prepare',
        'm6.transmission.send',
        'core.deadline.read',
        'core.task.create',
      ]),
    },
    locale: 'fr',
    correlationId: `svc:${correlation}:${Date.now().toString(36)}`,
  };
}

/** Services du socle et de M6 résolus à l'initialisation du module (jetons globaux). */
interface LateServices {
  referentials?: ReferentialService;
  storage?: ObjectStore;
  documents?: DocumentService;
  m6Submissions?: SubmissionService;
  cvp?: CvpChannelService;
  acks?: AckService;
  transferGuard?: TransferGuard;
  exportService?: M0ExportService;
  notifications?: NotificationService;
}

/** Boîte PV désactivée (Microsoft Graph non configuré, P-05). */
const DISABLED_MAILBOX: MailboxReader = {
  async listUnprocessed() {
    return [];
  },
  async markProcessed() {
    return undefined;
  },
};

const SERVICES = 'biovigil:m1:mount:LateServices';

/** Branche les services tardifs, les abonnements de M1 et vérifie la configuration. */
class M1MountInit implements OnModuleInit {
  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(SERVICES) private readonly late: LateServices,
    @Inject(CORE_SERVICE_TOKENS.events) private readonly events: PrismaEventBus,
    @Inject(M1_SUBMISSION_TOKENS.submission) private readonly submission: IcsrSubmissionService,
    @Inject('biovigil:m1:mount:ServiceAccount') private readonly accountId: string,
    @Inject(M1_CONNECTOR_TOKENS.connectors) private readonly connectors: IntakeConnectors,
  ) {}

  onModuleInit(): void {
    const get = <T>(token: string): T | undefined => {
      try {
        return this.moduleRef.get<T>(token, { strict: false });
      } catch {
        return undefined;
      }
    };
    this.late.storage = get<ObjectStore>(CORE_SERVICE_TOKENS.storage);
    this.late.referentials = get<ReferentialService>(CORE_SERVICE_TOKENS.referentials);
    this.late.documents = get<DocumentService>(CORE_SERVICE_TOKENS.documents);
    this.late.m6Submissions = get<SubmissionService>(M6_TOKENS.submissions);
    this.late.cvp = get<CvpChannelService>(M6_TOKENS.cvp);
    this.late.acks = get<AckService>(M6_TOKENS.acks);
    this.late.transferGuard = get<TransferGuard>(CORE_SERVICE_TOKENS.transferGuard);
    this.late.exportService = get<M0ExportService>(CORE_SERVICE_TOKENS.exports);
    this.late.notifications = get<NotificationService>(CORE_SERVICE_TOKENS.notifications);
    // Règles de signature des instantanés de M1 (déclarées par le module propriétaire).
    const esign = get<{ rules?: SigningRuleRegistry }>(CORE_SERVICE_TOKENS.esign);
    for (const rule of M1_SIGNING_RULES) {
      if (
        esign?.rules &&
        !esign.rules.snapshotRule(rule.entityModule, rule.entityType, rule.meaning)
      ) {
        esign.rules.registerSnapshotRule(rule);
      }
    }
    registerM1SubmissionSubscriptions(this.events.forModule('m1'), this.submission, () =>
      m1ServiceContext(this.accountId, 'events'),
    );
    // Connecteurs de réception : M4 (plainte avec EI, incident RSD) et M5 (extrait Canada Vigilance).
    const bus = this.events.forModule('m1');
    const ctx = () => m1ServiceContext(this.accountId, 'connectors');
    const onEvent = async (evt: { name: string; payload: unknown }) => {
      await handleConnectorEvent(this.connectors, ctx(), evt.name, evt.payload);
    };
    bus.subscribe('m1.quality_complaint_intake', supplyComplaintAdverseEventDetected, onEvent);
    bus.subscribe('m1.rsd_incident_ack', supplyRsdIncidentDetected, onEvent);
    bus.subscribe('m1.cv_extract_import', regwatchCvExtractLoaded, onEvent);
  }
}

/** Lecture d'un fichier téléversé (stockage de M0) pour les imports et réconciliations. */
function fileSource(late: LateServices) {
  return {
    async read(ctx: RequestContext, fileId: UUID): Promise<Uint8Array> {
      if (!late.storage) throw new Error('m1: stockage non monté');
      const f = await late.storage.get(ctx, fileId);
      return new Uint8Array(await new Response(f.stream).arrayBuffer());
    },
  };
}

/** Dépôt d'un texte (lettre de suivi, rapport de réconciliation) dans le dépôt documentaire de M0. */
function textDeposit(
  late: LateServices,
  type: 'correspondence' | 'report',
  classification: string,
) {
  return async (
    ctx: RequestContext,
    input: { bytes: Uint8Array; filename: string; title: string },
    link?: { module: 'm1'; type: string; id: UUID },
  ): Promise<{ documentVersionId: UUID }> => {
    if (!late.storage || !late.documents) throw new Error('m1: documents non montés');
    const stored = await late.storage.put(ctx, {
      bytes: input.bytes,
      mime: 'text/plain',
      filename: input.filename,
    });
    const doc = await late.documents.create(ctx, {
      type,
      title: input.title,
      module: 'm1',
      language: 'fr',
      confidentiality: 'confidential',
      classificationCode: classification,
      ...(link ? { links: [{ entity: link }] } : {}),
      source: { kind: 'upload', fileId: stored.fileId },
    });
    return { documentVersionId: doc.currentVersion.id };
  };
}

/** Rendu des exports par M0 documents (document généré puis PDF/A ou DOCX). */
function exportRenderer(late: LateServices): ExportRenderer {
  return {
    async renderDocument(ctx, input) {
      if (!late.documents || !late.exportService) throw new Error('m1: documents non montés');
      const doc = await late.documents.create(ctx, {
        type: 'report',
        title: input.title,
        module: 'm1',
        language: input.language,
        confidentiality: 'confidential',
        classificationCode: 'PV-04-EXPORT',
        links: input.links,
        source: { kind: 'generated', tiptapJson: input.tiptapJson as never },
      });
      const versionId = doc.currentVersion.id;
      return input.format === 'docx'
        ? late.exportService.renderDocx(ctx, versionId, { language: input.language })
        : late.exportService.renderPdfA(ctx, versionId, { language: input.language });
    },
    async putFile(ctx, input) {
      if (!late.storage) throw new Error('m1: stockage non monté');
      const f = await late.storage.put(ctx, {
        bytes: input.bytes,
        mime: input.mime,
        filename: input.filename,
      });
      return { fileId: f.fileId, sha256: f.sha256 };
    },
  };
}

/** Dépendances de la soumission E2B en production. */
function submissionDeps(
  db: PrismaClient,
  late: LateServices,
  env: Record<string, string | undefined>,
  accountId: string,
): M1SubmissionDeps {
  const hcProfile = loadHcProfileConfig(env);
  const sandbox = Boolean(env.M6_SANDBOX_CVP_URL) && env.NODE_ENV !== 'production';
  const xsd = env.HC_ICH_XSD_ENTRY ? ichXsdProvider(env.HC_ICH_XSD_ENTRY) : undefined;
  const need = <T>(v: T | undefined, what: string): T => {
    if (!v) throw new Error(`m1: ${what} non monté`);
    return v;
  };
  return {
    messages: new PrismaIcsrMessageRepository(db),
    m6: {
      create: (body) => need(late.m6Submissions, 'M6').request(m1ServiceContext(accountId), body),
      ...(sandbox
        ? {
            sendSandbox: async (submissionId: UUID) => {
              await need(late.cvp, 'canal CVP').send(m1ServiceContext(accountId), submissionId, {
                sandbox: true,
              });
            },
          }
        : {}),
    },
    documents: {
      async deposit(ctx, input) {
        const storage = need(late.storage, 'stockage');
        const retainUntil = new Date(Date.now() + 25 * 365.25 * 86_400_000).toISOString();
        const stored = await storage.put(ctx, {
          bytes: input.bytes,
          mime: 'application/xml',
          filename: input.filename,
          worm: { retainUntil: retainUntil as IsoInstant },
        });
        const doc = await need(late.documents, 'documents').create(ctx, {
          type: 'submission_package',
          title: input.title,
          module: 'm1',
          language: 'en',
          confidentiality: 'confidential',
          classificationCode: env.M1_E2B_CLASSIFICATION_CODE ?? 'PV-04-E2B',
          links: [{ entity: { module: 'm1', type: 'icsr_e2b_message', id: input.messageId } }],
          source: { kind: 'upload', fileId: stored.fileId },
        });
        return {
          attachmentId: stored.fileId,
          documentVersionId: doc.currentVersion.id,
          sha256: stored.sha256,
        };
      },
    },
    ackFiles: {
      async read(ctx, ref) {
        if (ref.ackId && late.acks) {
          const out = await late.acks.content(m1ServiceContext(accountId), ref.ackId);
          return new TextDecoder().decode(out.bytes);
        }
        const f = await need(late.storage, 'stockage').get(ctx, ref.fileId);
        return new Response(f.stream).text();
      },
    },
    options: {
      hcProfile,
      ...(xsd ? { xsd } : sandbox ? { xsd: testOnlyXsdProvider() } : {}),
    },
  };
}

/** Module Nest de montage de M1. */
@Module({})
export class M1MountModule {
  static forRoot(input: {
    db: PrismaClient;
    env: Record<string, string | undefined>;
    biomedOrganizationId: string;
    serviceAccountId: string;
  }): DynamicModule {
    const { db } = input;
    const late: LateServices = {};
    const repository = new PrismaIcsrRepository(db);
    const m1 = M1IcsrModule.forRoot({
      options: { biomedOrganizationId: input.biomedOrganizationId as UUID },
      platform: {
        inject: [
          CORE_SERVICE_TOKENS.clock,
          CORE_SERVICE_TOKENS.audit,
          CORE_SERVICE_TOKENS.events,
          CORE_SERVICE_TOKENS.authz,
          CORE_SERVICE_TOKENS.pii,
          CORE_SERVICE_TOKENS.esign,
          CORE_SERVICE_TOKENS.deadlines,
          CORE_SERVICE_TOKENS.tasks,
        ],
        useFactory: ((
          clock: Clock,
          audit: AuditService,
          events: PrismaEventBus,
          authz: AuthzService,
          pii: PiiCrypto,
          esign: EsignService,
          deadlines: PrismaDeadlineService,
          tasks: TaskService,
        ): M1Platform => ({
          clock,
          transactions: prismaM1Transactions(db),
          audit,
          events: events.forModule('m1'),
          authz,
          pii,
          esign,
          deadlines: deadlines.forModule('m1'),
          tasks,
          // Notifications résolues à l'initialisation (repli de l'alerte à M4 : tâche si absentes).
          notifications: {
            notify: (c, i) => {
              if (!late.notifications) throw new Error('m1: notifications non montées');
              return late.notifications.notify(c, i);
            },
            markRead: (c, ids) =>
              late.notifications ? late.notifications.markRead(c, ids) : Promise.resolve(),
            inbox: (c, p) => {
              if (!late.notifications) throw new Error('m1: notifications non montées');
              return late.notifications.inbox(c, p);
            },
          },
        })) as never,
      },
      repository,
      numbers: new SqlNumberAllocator((tctx: TxRequestContext) => ({
        query: async <R>(sql: string, params: unknown[]) => ({
          // Prisma transmet les entiers en `bigint` : l'année est typée pour `biovigil_number`.
          rows: await (tctx.tx as unknown as Prisma.TransactionClient).$queryRawUnsafe<R[]>(
            sql.replace('biovigil_number($1, $2)', 'biovigil_number($1, $2::integer)'),
            ...params,
          ),
        }),
      })),
      meddra: {
        store: new PrismaMeddraStore(db),
        files: {
          async read(ctx, fileId) {
            if (!late.storage) throw new Error('m1: stockage non monté');
            const f = await late.storage.get(ctx, fileId);
            return {
              name: `meddra-${fileId}.zip`,
              bytes: new Uint8Array(await new Response(f.stream).arrayBuffer()),
            };
          },
        },
        usage: new RepositoryMeddraUsageSource(repository, async () => ({
          caseIds: (
            await db.icsrCase.findMany({
              where: { status: { notIn: ['closed', 'nullified'] }, deletedAt: null },
              select: { id: true },
            })
          ).map((c) => c.id as UUID),
          productIds: [],
        })),
      },
      intake: {
        mailbox: DISABLED_MAILBOX,
        attachments: {
          async put(tctx, file) {
            if (!late.storage) throw new Error('m1: stockage non monté');
            const stored = await late.storage.put(tctx, {
              bytes: file.bytes,
              mime: file.contentType,
              filename: 'pv-intake-attachment.bin',
            });
            return stored.fileId;
          },
        },
        // Registre d'ingestion : table à créer (lot M1-15) ; mémoire du processus en attendant.
        ledger: new InMemoryIntakeIngestLedger() as IntakeIngestLedger,
      },
      submission: submissionDeps(db, late, input.env, input.serviceAccountId),
      // Lots « M1 fin 2 » : dépôts PostgreSQL et services de M0 (résolus tardivement).
      duplicates: new PrismaDuplicateStore(db),
      followUps: {
        store: new PrismaFollowUpStore(db),
        letters: {
          deposit: (ctx, i) => textDeposit(late, 'correspondence', 'PV-04-FOLLOWUP')(ctx, i),
        },
      },
      partners: {
        store: new PrismaPartnerStore(db),
        directory: {
          organizationOf: async (partnerId) =>
            (await db.partner.findUnique({ where: { id: partnerId } }))?.organizationId as
              | UUID
              | undefined,
        },
        transferGuard: {
          assertAllowed: (ctx, i) => {
            if (!late.transferGuard) throw new Error('m1: TransferGuard non monté');
            return late.transferGuard.assertAllowed(ctx, i);
          },
        },
        files: fileSource(late),
        reports: { deposit: (ctx, i) => textDeposit(late, 'report', 'PV-04-RECON')(ctx, i) },
      },
      exports: { renderer: exportRenderer(late) },
      connectors: { files: fileSource(late), cvIndex: new PrismaCvExtractIndex(db) },
      fallback: new PrismaFallbackStore(db),
      // API agrégée (M1-32) : substances d'un produit lues dans le référentiel de M0.
      aggregate: {
        substancesOf: async (productId) => {
          if (!late.referentials) throw new Error('m1: référentiels non montés');
          return (await late.referentials.getProduct(productId)).substanceIds as UUID[];
        },
      },
    });
    return {
      module: M1MountModule,
      imports: [m1],
      controllers: [...M1_CONTROLLERS],
      providers: [
        { provide: SERVICES, useValue: late },
        { provide: 'biovigil:m1:mount:ServiceAccount', useValue: input.serviceAccountId },
        M1MountInit,
      ],
    };
  }
}

/** Fabrique du registre des modules métier. */
export const m1Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M1 non monté : services de plateforme absents');
    return undefined;
  }
  if (!ctx.env.PII_BLIND_INDEX_KEY) {
    ctx.warn('M1 non monté : PII_BLIND_INDEX_KEY absent (chiffrement des PII exigé)');
    return undefined;
  }
  return {
    manifest: M1_MANIFEST,
    routes: M1_ROUTES,
    nestModule: M1MountModule.forRoot({
      db: ctx.db,
      env: ctx.env,
      biomedOrganizationId: ctx.env.M1_BIOMED_ORGANIZATION_ID ?? SYNTH_BIOMED_ORG,
      serviceAccountId: ctx.env.M1_SERVICE_ACCOUNT_ID ?? SYNTH_M1_SERVICE_ACCOUNT,
    }),
  };
};
