/**
 * Banc d'essai de M4 sur les simulacres de `@biovigil/testing` : cœur de plateforme (audit
 * chaîné, outbox, autorisation, PII), simulacres métier (esign + OIDC factice, échéances avec les
 * règles `M4_*`, tâches), dépôt et numérotation en mémoire, services de M4. Soumissions : doublure
 * {@link RecordingSubmissionPort} par défaut, ou port réel vers les services de M6 en mémoire.
 * Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import type { EsignProof, JsonValue, RequestContext, UUID } from '@biovigil/contracts';
import { M4_DEADLINE_RULES, M4_TASK_TYPES } from '@biovigil/contracts/m4';
import { FakeClock, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness, type InMemoryBusiness } from '@biovigil/testing/business';
import { InMemoryM4FlagSource, M4Flags } from '../common/flags.js';
import { M4_MANIFEST } from '../common/manifest.js';
import { InMemoryM4NumberAllocator } from '../common/numbering.js';
import type { M4Platform } from '../common/platform.js';
import { RecordingSubmissionPort, type M4SubmissionPort } from '../common/submissions.js';
import { createM4Services, type M4Services } from '../services.js';
import { InMemoryM4Store } from '../store/store.js';

/** Licence RSD d'installation synthétique. */
export const SYNTH_FACILITY_LICENCE = '019acb00-0000-7000-9000-0000004c0001' as UUID;
/** Présentation (DIN fictif) synthétique. */
export const SYNTH_PRESENTATION = '019acb00-0000-7000-9000-0000004d0001' as UUID;
/** DIN fictif de la présentation synthétique. */
export const SYNTH_DIN = '99000001';
/** Substance désignée synthétique (« Bio-Oxycodone »). */
export const SYNTH_SUBSTANCE = '019acb00-0000-7000-9000-0000004e0001' as UUID;
/** Concédant synthétique. */
export const SYNTH_LICENSOR = '019acb00-0000-7000-9000-0000004f0001' as UUID;

/** Banc d'essai de M4. */
export interface M4TestBed extends M4Services {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M4Platform;
  store: InMemoryM4Store;
  flagSource: InMemoryM4FlagSource;
  submissions: M4SubmissionPort;
  /** Désignations réglementaires synthétiques (personne → rp, qp, aqp). */
  designations: Map<string, string[]>;
  /** Contexte d'un acteur synthétique ayant ces rôles. */
  as(...roles: string[]): RequestContext;
  /** Contexte système (consommateurs d'événements). */
  system(): RequestContext;
  /** Fournit une preuve de signature (défi → jeton OIDC frais). */
  proof(ctx: RequestContext, challenge: { challengeId: UUID }): EsignProof;
  /** Signe un instantané quelconque (dérogation d'échéance M0, etc.). */
  signSnapshot(
    ctx: RequestContext,
    entity: { module: string; type: string; id: UUID },
    snapshot: JsonValue,
    meaning: 'approved' | 'reviewed' | 'authored' | 'submitted' | 'witnessed',
  ): Promise<UUID>;
}

/** Crée le banc d'essai (horloge fixée à `now`). */
export function createM4TestBed(
  now = '2027-03-10T19:05:00Z',
  opts: { submissions?: M4SubmissionPort; core?: InMemoryCore; biz?: InMemoryBusiness } = {},
): M4TestBed {
  const core =
    opts.core ??
    createInMemoryCore({
      clock: new FakeClock(new Date(now)),
      manifests: [M4_MANIFEST],
      actor: { roles: ['qa'] },
    });
  const clock = core.clock as FakeClock;
  const biz =
    opts.biz ??
    createInMemoryBusiness({ core, rules: M4_DEADLINE_RULES, taskTypes: M4_TASK_TYPES });
  const flagSource = new InMemoryM4FlagSource();
  const designations = new Map<string, string[]>();
  const submissions = opts.submissions ?? new RecordingSubmissionPort();
  const platform: M4Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m4'),
    authz: core.authz,
    pii: core.pii,
    esign: biz.esign,
    deadlines: biz.deadlines.forModule('m4'),
    tasks: biz.tasks,
    flags: new M4Flags(flagSource),
    submissions,
    options: { defaultFacilityLicenceId: SYNTH_FACILITY_LICENCE },
    storage: core.storage,
    persons: { activeRegulatoryRoles: async (id) => designations.get(id) ?? [] },
    products: {
      designatedSubstanceOf: async (id) =>
        id === SYNTH_PRESENTATION ? { substanceId: SYNTH_SUBSTANCE, mgPerUnit: '10' } : undefined,
    },
  };
  const store = new InMemoryM4Store((tx, fn) => core.transactions.onRollback(tx, fn));
  const numbers = new InMemoryM4NumberAllocator((tctx, fn) =>
    core.transactions.onRollback(tctx.tx, fn),
  );
  const system = () => core.context({ actor: { kind: 'system', roles: [], permissions: [] } });
  const services = createM4Services({ platform, store, numbers, systemContext: system });
  services.imports.presentations = {
    presentationIdByDin: async (din) => (din === SYNTH_DIN ? SYNTH_PRESENTATION : undefined),
  };
  services.imports.licensors = {
    partnerIdByCode: async (code) => (code === 'LIC-SYNTH' ? SYNTH_LICENSOR : undefined),
  };
  const users = new Map<string, RequestContext>();
  const as = (...roles: string[]) => {
    const key = [...roles].sort().join(',');
    let ctx = users.get(key);
    if (!ctx) {
      // Un utilisateur synthétique distinct par jeu de rôles (séparation des tâches).
      const id = `019acb00-0000-7000-9000-${(0x4a0000 + users.size + 1).toString(16).padStart(12, '0')}`;
      ctx = core.context({ actor: { id: id as UUID, roles } });
      core.authz.registerUser({
        userId: ctx.actor.id,
        displayName: `SYNTH ${key}`,
        email: `synth-m4-${users.size}@exemple.test`,
        status: 'active',
        roles: roles.map((code) => ({ code, validFrom: '2026-01-01T00:00:00.000Z' })),
      });
      users.set(key, ctx);
    }
    return ctx;
  };
  const proof = (ctx: RequestContext, challenge: { challengeId: UUID }): EsignProof => ({
    challengeId: challenge.challengeId,
    idToken: biz.oidc.issueIdToken({
      sub: ctx.actor.id,
      nonce: biz.esign.nonceOf(challenge.challengeId) ?? '',
    }),
  });
  return {
    ...services,
    core,
    biz,
    clock,
    platform,
    store,
    flagSource,
    submissions,
    designations,
    as,
    system,
    proof,
    signSnapshot: async (ctx, entity, snapshot, meaning) => {
      const challenge = await biz.esign.createChallenge(ctx, {
        target: { kind: 'entity_snapshot', entity: entity as never, snapshot },
        meaning,
      });
      const sig = await core.transactions.run(ctx, (tctx) =>
        biz.esign.sign(tctx, proof(ctx, challenge)),
      );
      return sig.id;
    },
  };
}
