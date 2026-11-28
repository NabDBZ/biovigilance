/**
 * Exécution de la suite de contrat de plateforme sur les simulacres en mémoire (critère de fin
 * du lot M0-07).
 */
import type { BiovigilModuleManifest, RoleCode } from '@biovigil/contracts';
import { createInMemoryCore } from '../../src/core/create-core.js';
import { SEED_IDS } from '../../src/referentials/synthetic-seed.js';
import { describePlatformContract, type PlatformContractFixture } from './index.js';

/** Manifeste synthétique d'un module consommateur (type d'entité réglementée avec PII). */
export const syntheticManifest: BiovigilModuleManifest = {
  module: 'm1',
  contractsVersion: '^0.1.0',
  permissions: [
    {
      code: 'm1.synthetic_case.read',
      labelKey: 'permissions.m1.synthetic_case.read',
      defaultRoles: ['pv_head'],
    },
  ],
  entityTypes: [
    {
      module: 'm1',
      type: 'synthetic_case',
      labelKey: 'entities.m1.synthetic_case',
      regulated: true,
      piiPaths: ['$.patient.initials'],
      retentionClass: 'PV_RECORDS_25Y',
      urlPath: (id) => `/m1/cases/${id}`,
      searchable: false,
    },
  ],
  deadlineRules: [],
  events: [],
};

function fixture(): PlatformContractFixture {
  const core = createInMemoryCore({ manifests: [syntheticManifest] });
  return {
    audit: core.audit,
    events: core.events,
    authz: core.authz,
    storage: core.storage,
    pii: core.pii,
    transferGuard: core.transferGuard,
    settings: core.settings,
    referentials: core.referentials,
    context: (roles: RoleCode[]) => core.context({ actor: { roles } }),
    transaction: (ctx, fn) => core.transaction(ctx, fn),
    deliverEvents: () => core.flush(),
    regulatedEntity: { module: 'm1', type: 'synthetic_case', piiPath: 'patient.initials' },
    tamperAudit: async (seq) => core.audit.tamperForTest(seq, { reason: 'altération synthétique' }),
    organizations: { inQuebec: SEED_IDS.orgBiomed, outsideQuebec: SEED_IDS.orgPartnerIndia },
    authorizeTransfer: async (ctx, input) => {
      await core.transferGuard.authorize(ctx, input);
    },
    overwriteObject: (ctx, fileId, bytes) => core.storage.overwrite(ctx, fileId, bytes),
    now: () => core.clock.now(),
    advanceClock: (ms) => {
      core.clock.advance(ms);
    },
    knownDin: '99000001',
  };
}

describePlatformContract('simulacres en mémoire', fixture);
