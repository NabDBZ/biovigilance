/**
 * Banc d'essai de M7 sur les simulacres de `@biovigil/testing` : cœur de plateforme (audit
 * chaîné, outbox, autorisation), esign avec OIDC factice, versions de documents en mémoire,
 * dépôt en mémoire et services de M7. Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type DeadlineService,
  type RequestContext,
  type SignatureChallenge,
  type SignatureMeaning,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';
import { M7_DEADLINE_RULES, M7_TASK_TYPES } from '@biovigil/contracts/m7';
import { M7_API_MANIFEST } from '../common/manifest.js';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { FakeClock, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import {
  createInMemoryBusiness,
  idTokenForChallenge,
  type InMemoryBusiness,
} from '@biovigil/testing/business';
import { newId, type M7DocumentPort, type M7Platform } from '../common/platform.js';
import type { ValidationService } from '../releases/validation.service.js';
import { createM7Services, type M7Services } from '../services.js';
import { InMemoryM7Store } from '../store/store.js';

/** Versions de documents de M0 (simulacre `biz.documents`), port {@link M7DocumentPort}. */
export class InMemoryM7Documents implements M7DocumentPort {
  constructor(private readonly biz: InMemoryBusiness) {}

  async getVersion(_ctx: RequestContext, id: UUID): Promise<VersionView | undefined> {
    try {
      return this.biz.documents.getVersion(id);
    } catch {
      return undefined;
    }
  }

  /** Crée un rapport synthétique soumis à la revue (version figée), revu par `reviewer`. */
  async vsr(author: RequestContext, title = 'SYNTH VSR'): Promise<UUID> {
    const d = await this.biz.documents.create(author, {
      type: 'validation_record',
      title,
      module: 'm7',
      language: 'fr',
      classificationCode: 'TEST',
      source: { kind: 'blank' },
    });
    await this.biz.documents.submitForReview(author, d.currentVersion.id);
    return d.currentVersion.id;
  }
}

/** Banc d'essai de M7. */
export interface M7TestBed {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M7Platform;
  store: InMemoryM7Store;
  documents: InMemoryM7Documents;
  validation: ValidationService;
  /** Sessions d'inspection simulées de M0. */
  m0Sessions: Map<UUID, { input: unknown; closed: boolean; items: UUID[] }>;
  /** Annuaire synthétique (rôle → utilisateurs). */
  directory: Map<string, UUID[]>;
  /** Tous les services de M7. */
  svc: M7Services;
  /** Contexte d'un utilisateur synthétique ayant ces rôles. */
  as(roles: string[], id?: string): RequestContext;
  /** Compte de service (CI, pipeline) avec ces permissions. */
  service(permissions: string[]): RequestContext;
  /** Preuve de signature fraîche (défi + jeton OIDC factice) sur une version ou un instantané. */
  esign(
    ctx: RequestContext,
    target: { documentVersionId: UUID } | { snapshot: Record<string, string> },
    meaning?: SignatureMeaning,
  ): Promise<{ challengeId: UUID; idToken: string }>;
  /** Preuve fraîche (jeton OIDC factice) pour un défi créé par un endpoint `…/sign-challenge`. */
  proof(ctx: RequestContext, challenge: SignatureChallenge): { challengeId: UUID; idToken: string };
}

/**
 * Parité avec le moteur réel (`@biovigil/deadlines`) : toute planification exige une preuve du
 * jour 0 (`errors.deadlines.day0_evidence_required`), que le simulacre ne contrôle pas.
 */
export function requireDay0Evidence(deadlines: DeadlineService): DeadlineService {
  return new Proxy(deadlines, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver) as unknown;
      if (prop !== 'schedule' || typeof value !== 'function') {
        return typeof value === 'function' ? value.bind(target) : value;
      }
      return (ctx: unknown, input: Parameters<DeadlineService['schedule']>[1]) => {
        const ev = input.day0Evidence;
        if (!ev || (!ev.documentId && !ev.note?.trim())) {
          throw new BiovigilError('VALIDATION', 'errors.deadlines.day0_evidence_required', {
            rule: input.rule,
          });
        }
        return (value as DeadlineService['schedule']).call(target, ctx as never, input);
      };
    },
  });
}

/** Crée le banc d'essai (horloge fixée à `now`). */
export function createM7TestBed(now = '2026-12-07T15:00:00Z'): M7TestBed {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M7_API_MANIFEST],
    actor: { roles: ['qa'] },
  });
  const biz = createInMemoryBusiness({
    core,
    rules: M7_DEADLINE_RULES,
    taskTypes: M7_TASK_TYPES,
    holidays: new InMemoryHolidayProvider([]),
  });
  const documents = new InMemoryM7Documents(biz);
  const directory = new Map<string, UUID[]>();
  const sessions = new Map<UUID, { input: unknown; closed: boolean; items: UUID[] }>();
  const platform: M7Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m7'),
    authz: core.authz,
    esign: biz.esign,
    settings: core.settings,
    documents,
    deadlines: requireDay0Evidence(biz.deadlines.forModule('m7')),
    pii: core.pii,
    inspectionSessions: {
      open: async (_ctx, input) => {
        const id = newId(clock);
        sessions.set(id, { input, closed: false, items: [] });
        return { id };
      },
      close: async (_ctx, id) => {
        const s = sessions.get(id);
        if (s) s.closed = true;
      },
      addItem: async (_ctx, id, versionId) => {
        sessions.get(id)?.items.push(versionId);
      },
    },
    directory: { usersWithRole: async (role) => [...(directory.get(role) ?? [])] },
  };
  const store = new InMemoryM7Store((tx, fn) => core.transactions.onRollback(tx, fn));
  const svc = createM7Services(platform, store);
  return {
    core,
    biz,
    clock,
    platform,
    store,
    documents,
    validation: svc.validation,
    directory,
    m0Sessions: sessions,
    svc,
    as: (roles, id) => core.context({ actor: { roles, ...(id ? { id: id as UUID } : {}) } }),
    service: (permissions) =>
      core.context({ actor: { kind: 'service', roles: ['svc_ci_synth'], permissions } }),
    proof: (ctx, challenge) => ({
      challengeId: challenge.challengeId,
      idToken: idTokenForChallenge(biz.oidc, challenge.reauthUrl, { sub: ctx.actor.id }),
    }),
    async esign(ctx, target, meaning = 'approved') {
      const c = await biz.esign.createChallenge(ctx, {
        target:
          'documentVersionId' in target
            ? { kind: 'document_version', documentVersionId: target.documentVersionId }
            : {
                kind: 'entity_snapshot',
                entity: { module: 'm7', type: 'connector', id: newId(clock) },
                snapshot: target.snapshot,
              },
        meaning,
      });
      return {
        challengeId: c.challengeId,
        idToken: idTokenForChallenge(biz.oidc, c.reauthUrl, { sub: ctx.actor.id }),
      };
    },
  };
}
