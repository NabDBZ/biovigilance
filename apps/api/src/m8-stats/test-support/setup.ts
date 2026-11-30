/**
 * Banc d'essai de M8 sur les simulacres de `@biovigil/testing` : cœur (audit chaîné, outbox,
 * autorisation, stockage, paramètres), simulacres métier (documents, esign + OIDC factice,
 * échéances avec la règle `M8_EXEC_MONTHLY_REPORT`), dépôt M8 en mémoire chargé du jeu fixe
 * `fixture-kpi@1`. **Données synthétiques seulement.**
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { M8_DEADLINE_RULES, M8_MANIFEST } from '@biovigil/contracts/m8';
import { FakeClock, createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness, type InMemoryBusiness } from '@biovigil/testing/business';
import type { M8Platform } from '../common/platform.js';
import { approvedCatalogueRows } from '../definitions/catalogue-rows.js';
import { loadKpiFixture } from '../metrics/fixture.js';
import { createM8Services, type M8Services } from '../services.js';
import { MemoryM8Store } from '../store/store.js';

/** Banc d'essai de M8. */
export interface M8TestBed extends M8Services {
  core: InMemoryCore;
  biz: InMemoryBusiness;
  clock: FakeClock;
  platform: M8Platform;
  store: MemoryM8Store;
  /** Contexte d'un acteur synthétique ayant ces rôles (un utilisateur par jeu de rôles). */
  as(...roles: string[]): RequestContext;
  /** Second utilisateur distinct ayant ces rôles. */
  other(...roles: string[]): RequestContext;
}

/** Crée le banc d'essai (horloge fixée à `now`, dépôt chargé du jeu fixe). */
export function createM8TestBed(now = '2027-03-01T15:00:00Z'): M8TestBed {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M8_MANIFEST],
    actor: { roles: ['qa'] },
    strictEntityTypes: false,
  });
  const biz = createInMemoryBusiness({ core, rules: M8_DEADLINE_RULES, taskTypes: [] });
  const platform: M8Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m8'),
    authz: core.authz,
    esign: biz.esign,
    deadlines: biz.deadlines.forModule('m8'),
    documents: biz.documents,
    exports: biz.exports,
    storage: core.storage,
    settings: core.settings,
  };
  const store = new MemoryM8Store();
  store.factList = loadKpiFixture().facts;
  const services = createM8Services({ platform, store });
  const users = new Map<string, RequestContext>();
  const make = (key: string, roles: string[]) => {
    let ctx = users.get(key);
    if (!ctx) {
      const id = `019acb00-0000-7000-9000-8${String(users.size + 1).padStart(11, '0')}` as UUID;
      ctx = core.context({ actor: { id, roles } });
      core.authz.registerUser({
        userId: ctx.actor.id,
        displayName: `SYNTH ${key}`,
        email: `synth-m8-${users.size}@exemple.test`,
        status: 'active',
        roles: roles.map((code) => ({ code, validFrom: '2026-01-01T00:00:00.000Z' })),
      });
      users.set(key, ctx);
    }
    return ctx;
  };
  const as = (...roles: string[]) => make([...roles].sort().join(','), roles);
  const other = (...roles: string[]) => make(`other:${[...roles].sort().join(',')}`, roles);
  return { ...services, core, biz, clock, platform, store, as, other };
}

/** Preuve de signature : jeton OIDC frais de l'IdP factice pour le défi de l'acteur. */
export function proofFor(
  t: Pick<M8TestBed, 'biz'>,
  ctx: RequestContext,
  challengeId: string,
): { challengeId: string; idToken: string } {
  const idToken = t.biz.oidc.issueIdToken({
    sub: ctx.actor.id,
    nonce: t.biz.esign.nonceOf(challengeId as UUID) ?? '',
  });
  return { challengeId, idToken };
}

/** Approuve (directement en base de test) les définitions du catalogue : jeu de démonstration. */
export async function approveCatalogue(t: Pick<M8TestBed, 'store' | 'clock' | 'core'>) {
  const rows = approvedCatalogueRows(
    '019acb00-0000-7000-9000-800000000099',
    t.clock.now(),
    (code) => `019acb00-0000-7000-9000-8${code.slice(-3).padStart(11, '0')}`,
  );
  for (const r of rows) await t.store.definitions.save({} as never, r);
}

/** Contexte du compte de service de M8 (permission technique `m8.job.run`, aucun rôle humain). */
export function serviceContext(t: Pick<M8TestBed, 'as'>): RequestContext {
  const base = t.as('qa');
  return {
    ...base,
    actor: {
      ...base.actor,
      id: '019acb00-0000-7000-9000-8000000000a8' as UUID,
      permissions: new Set([
        'm8.job.run',
        'core.document.create',
        'core.document.read',
        'core.document.edit',
        'core.deadline.read',
      ]),
    },
  };
}
