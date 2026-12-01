/**
 * Banc d'essai de M6 sur les simulacres de `@biovigil/testing` : cœur de plateforme (audit
 * chaîné, outbox, autorisation), simulacres métier (esign + OIDC factice, échéances, tâches),
 * versions de documents en mémoire, dépôt en mémoire et services de M6. Données synthétiques
 * seulement.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { ModuleCode, RequestContext, UUID, VersionView } from '@biovigil/contracts';
import { m4Manifest } from '@biovigil/contracts/m4';
import { M6_DEADLINE_RULES, M6_TASK_TYPES } from '@biovigil/contracts/m6';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { FakeClock, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness, type InMemoryBusiness } from '@biovigil/testing/business';
import { M6_MANIFEST } from '../common/manifest.js';
import {
  NO_QUALIFIED_CONNECTORS,
  newId,
  type M6DocumentPort,
  type M6Platform,
  type M6QualificationPort,
} from '../common/platform.js';
import type { As2Transport, EmailTransport, FaxTransport } from '@biovigil/gateway';
import type { M6ModuleOptions } from '../common/options.js';
import { InMemoryM6Store } from '../store/store.js';
import { createM6Services, type M6Services } from '../services.js';

/** Versions de documents synthétiques (port {@link M6DocumentPort}). */
export class InMemoryDocumentVersions implements M6DocumentPort {
  private readonly versions = new Map<UUID, VersionView>();

  constructor(private readonly core: InMemoryCore) {}

  async getVersion(_ctx: RequestContext, id: UUID): Promise<VersionView | undefined> {
    return this.versions.get(id);
  }

  /** Ajoute une version figée dont le rendu est déposé dans le stockage en mémoire. */
  async add(input: {
    bytes: Uint8Array;
    filename: string;
    mime: string;
    status?: VersionView['status'];
    format?: string;
  }): Promise<UUID> {
    const stored = await this.core.storage.put(this.core.context(), {
      bytes: input.bytes,
      mime: input.mime,
      filename: input.filename,
    });
    const id = newId(this.core.clock);
    this.versions.set(id, {
      id,
      version: '1.0',
      status: input.status ?? 'signed',
      hashSha256: createHash('sha256').update(input.bytes).digest('hex'),
      renditions: [
        {
          format: input.format ?? 'original',
          language: 'fr',
          fileId: stored.fileId,
          sha256: stored.sha256,
        },
      ],
      signatures: [],
      steps: [],
    });
    return id;
  }
}

/** Qualifications M7 contrôlables par les tests. */
export class InMemoryQualifications implements M6QualificationPort {
  readonly qualified = new Set<string>();
  async isQualified(id: string): Promise<boolean> {
    return this.qualified.has(id);
  }
}

/** Banc d'essai de M6. */
export interface M6TestBed extends M6Services {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M6Platform;
  store: InMemoryM6Store;
  documents: InMemoryDocumentVersions;
  qualifications: InMemoryQualifications;
  /** Contexte d'un utilisateur synthétique ayant ces rôles. */
  as(...roles: string[]): RequestContext;
  /** Contexte du compte de service d'un module amont (`svc_<module>_synth`, M0-15). */
  service(module: ModuleCode, permissions?: string[]): RequestContext;
  /** Contexte système (file d'envoi, récepteur AS2). */
  system(): RequestContext;
}

/** Crée le banc d'essai (horloge fixée à `now`). */
export function createM6TestBed(
  now = '2026-12-04T15:00:00Z',
  opts: {
    options?: M6ModuleOptions;
    transport?: As2Transport;
    emailTransport?: EmailTransport;
    faxTransport?: FaxTransport;
  } = {},
): M6TestBed {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M6_MANIFEST],
    actor: { roles: ['pv_head'] },
  });
  const biz = createInMemoryBusiness({
    core,
    // Règles de M4 : échéances amont synthétiques (essais des règles techniques de M6).
    rules: [...M6_DEADLINE_RULES, ...m4Manifest.deadlineRules],
    taskTypes: M6_TASK_TYPES,
    holidays: new InMemoryHolidayProvider([]),
  });
  const documents = new InMemoryDocumentVersions(core);
  const qualifications = new InMemoryQualifications();
  const platform: M6Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m6'),
    authz: core.authz,
    esign: biz.esign,
    tasks: biz.tasks,
    storage: core.storage,
    settings: core.settings,
    holidays: new InMemoryHolidayProvider([]),
    documents,
    deadlines: {
      get: (ctx, id) => biz.deadlines.get(ctx, id).catch(() => undefined),
      schedule: (ctx, input) => biz.deadlines.forModule('m6').schedule(ctx, input),
      markMet: (ctx, id, evidence) => biz.deadlines.forModule('m6').markMet(ctx, id, evidence),
      listForEntity: (entity) => biz.deadlines.listForEntity(entity),
    },
    qualifications: qualifications ?? NO_QUALIFIED_CONNECTORS,
  };
  const store = new InMemoryM6Store((tx, fn) => core.transactions.onRollback(tx, fn));
  const system = () => core.context({ actor: { kind: 'system', roles: [], permissions: [] } });
  const services = createM6Services({
    platform,
    store,
    ...(opts.options ? { options: opts.options } : {}),
    ...(opts.transport ? { transport: opts.transport } : {}),
    ...(opts.emailTransport ? { emailTransport: opts.emailTransport } : {}),
    ...(opts.faxTransport ? { faxTransport: opts.faxTransport } : {}),
    systemContext: system,
  });
  return {
    ...services,
    core,
    biz,
    clock,
    platform,
    store,
    documents,
    qualifications,
    as: (...roles) => core.context({ actor: { roles } }),
    service: (
      module,
      permissions = ['m6.submission.request', 'm6.submission.read', 'core.deadline.read'],
    ) =>
      core.context({
        actor: { kind: 'service', roles: [`svc_${module}_synth`], permissions },
      }),
    system,
  };
}
