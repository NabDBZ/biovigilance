/**
 * Suite de tests de contrat de plateforme (`@biovigil/testing/contract-tests/platform`, M0 §7.1) :
 * les simulacres en mémoire et les implémentations réelles (vague 1) l'exécutent avec leur propre
 * fixture.
 *
 * ```ts
 * import { describePlatformContract } from '@biovigil/testing/contract-tests/platform';
 * describePlatformContract('implémentation réelle', () => maFixture());
 * ```
 *
 * Dépendance pair : `vitest`.
 *
 * @packageDocumentation
 */
import { describeAuditContract } from './audit.contract.js';
import { describeAuthzContract } from './authz.contract.js';
import { describeEventBusContract } from './events.contract.js';
import type { PlatformFixtureFactory } from './fixture.js';
import { describePiiCryptoContract, describeTransferGuardContract } from './pii.contract.js';
import {
  describeReferentialsContract,
  describeSettingsContract,
} from './settings-referentials.contract.js';
import { describeObjectStoreContract } from './storage.contract.js';

export * from './fixture.js';
export { PII_CANARY, describeAuditContract } from './audit.contract.js';
export { describeAuthzContract } from './authz.contract.js';
export { describeEventBusContract } from './events.contract.js';
export { describePiiCryptoContract, describeTransferGuardContract } from './pii.contract.js';
export {
  describeReferentialsContract,
  describeSettingsContract,
} from './settings-referentials.contract.js';
export { describeObjectStoreContract } from './storage.contract.js';

/** Exécute toute la suite de contrat de plateforme sur une implémentation. */
export function describePlatformContract(name: string, setup: PlatformFixtureFactory): void {
  describeAuditContract(name, setup);
  describeEventBusContract(name, setup);
  describeAuthzContract(name, setup);
  describeObjectStoreContract(name, setup);
  describePiiCryptoContract(name, setup);
  describeTransferGuardContract(name, setup);
  describeSettingsContract(name, setup);
  describeReferentialsContract(name, setup);
}
