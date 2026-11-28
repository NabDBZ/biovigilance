/**
 * Contrat de `AuthzService` (M0 §4.2 ; REQ-M0-011, REQ-M0-016) : matrice rôle × permission de M0
 * (rôles ✔ seulement : les rôles ◐ peuvent être restreints par une politique ABAC) et refus par
 * défaut.
 *
 * @packageDocumentation
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { CORE_PERMISSIONS, ROLE_CODES, type RoleCode } from '@biovigil/contracts';
import {
  expectBiovigilError,
  type PlatformContractFixture,
  type PlatformFixtureFactory,
} from './fixture.js';

/** Suite de contrat de l'autorisation. */
export function describeAuthzContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — AuthzService (contrat)`, () => {
    let f: PlatformContractFixture;
    beforeEach(async () => {
      f = await setup();
    });

    it('REQ-M0-016 : refuse par défaut une permission inconnue', async () => {
      expect(await f.authz.can(f.context(['pv_head', 'qa']), 'core.synthetic.unknown')).toBe(false);
      expect(await f.authz.can(f.context([]), 'core.audit.read')).toBe(false);
    });

    it('REQ-M0-016 : `assert` lève FORBIDDEN', async () => {
      await expectBiovigilError(
        f.authz.assert(f.context(['pv_specialist']), 'core.audit.export'),
        'FORBIDDEN',
      );
      await expect(
        f.authz.assert(f.context(['pv_head']), 'core.audit.export'),
      ).resolves.toBeUndefined();
    });

    it("REQ-M0-016 : l'administrateur ne démasque pas de PII et ne signe pas ; les lecteurs n'écrivent pas", async () => {
      expect(await f.authz.can(f.context(['admin_system']), 'core.pii.unmask')).toBe(false);
      expect(await f.authz.can(f.context(['admin_system']), 'core.document.approve')).toBe(false);
      expect(await f.authz.can(f.context(['executive_reader']), 'core.referential.write')).toBe(
        false,
      );
      expect(await f.authz.can(f.context(['read_only_auditor']), 'core.document.edit')).toBe(false);
    });

    describe('matrice §4.2 (paramétrée)', () => {
      for (const def of CORE_PERMISSIONS) {
        const unconditional = def.defaultRoles.filter(
          (r) => !(def.conditionalRoles ?? []).includes(r as RoleCode),
        ) as RoleCode[];
        const denied = ROLE_CODES.filter((r) => !def.defaultRoles.includes(r));
        it(`${def.code} : ✔ ${unconditional.join(', ') || '—'} ; — ${denied.length} rôle(s)`, async () => {
          for (const role of unconditional)
            expect(await f.authz.can(f.context([role]), def.code), role).toBe(true);
          for (const role of denied)
            expect(await f.authz.can(f.context([role]), def.code), role).toBe(false);
        });
      }
    });
  });
}
