/**
 * Contrats de `PiiCrypto` et de `TransferGuard` (M0 §5.1, §7.1.12 ; REQ-M0-058, REQ-M0-060,
 * REQ-M0-061, REQ-M0-063 ; Loi 25, art. 17).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { PII_MASK_KINDS, type EntityRef, type UUID } from '@biovigil/contracts';
import {
  errorText,
  expectBiovigilError,
  expectRejection,
  syntheticUuid,
  type PlatformContractFixture,
  type PlatformFixtureFactory,
} from './fixture.js';
import { PII_CANARY } from './audit.contract.js';

/** Suite de contrat du chiffrement des PII. */
export function describePiiCryptoContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — PiiCrypto (contrat)`, () => {
    let f: PlatformContractFixture;
    const scope = (): EntityRef => ({
      module: f.regulatedEntity.module,
      type: f.regulatedEntity.type,
      id: randomUUID() as UUID,
    });
    beforeEach(async () => {
      f = await setup();
    });

    it('REQ-M0-060 : chiffre sans laisser de texte clair, déchiffre et audite `view_pii`', async () => {
      const s = scope();
      const cipher = await f.pii.encrypt(s, PII_CANARY);
      expect(Buffer.from(cipher).toString('utf8')).not.toContain(PII_CANARY);
      expect(Buffer.from(cipher).toString('latin1')).not.toContain(PII_CANARY);
      const ctx = f.context(['pv_head']);
      expect(await f.pii.decrypt(ctx, s, cipher, 'display_unmasked')).toBe(PII_CANARY);
      const history = await f.audit.history(f.context(['qa']), s);
      expect(history.some((h) => h.action === 'view_pii')).toBe(true);
    });

    it('REQ-M0-016 : refuse le démasquage sans `core.pii.unmask`', async () => {
      const s = scope();
      const cipher = await f.pii.encrypt(s, PII_CANARY);
      const err = await expectBiovigilError(
        f.pii.decrypt(f.context(['admin_system']), s, cipher, 'display_unmasked'),
        'FORBIDDEN',
      );
      expect(errorText(err)).not.toContain(PII_CANARY);
    });

    it('REQ-M0-063 : le masque ne révèle jamais la valeur', () => {
      for (const kind of PII_MASK_KINDS) {
        const masked = f.pii.mask(PII_CANARY, kind);
        expect(masked).not.toContain(PII_CANARY);
        expect(masked).not.toContain(PII_CANARY.slice(0, 3));
        expect(f.pii.mask('A', kind)).toBe(masked);
      }
    });

    it('index aveugle : HMAC-SHA-256 déterministe, normalisé et propre au champ', () => {
      const a = f.pii.blindIndex('Éloïse  Synthétique', 'patient.name');
      expect(a).toMatch(/^[0-9a-f]{64}$/);
      expect(f.pii.blindIndex(' eloise synthetique ', 'patient.name')).toBe(a);
      expect(f.pii.blindIndex('Éloïse Synthétique', 'reporter.name')).not.toBe(a);
      expect(a).not.toContain('eloise');
    });

    it('REQ-M0-061 : après effacement cryptographique, la donnée est illisible', async () => {
      const s = scope();
      const cipher = await f.pii.encrypt(s, PII_CANARY);
      await f.pii.shred(f.context(['qa']), s, syntheticUuid(0x5d) as UUID);
      await expectRejection(f.pii.decrypt(f.context(['pv_head']), s, cipher, 'export'));
    });
  });
}

/** Suite de contrat du contrôle des communications hors Québec. */
export function describeTransferGuardContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — TransferGuard (contrat)`, () => {
    let f: PlatformContractFixture;
    const purpose = 'Réconciliation SDEA synthétique';
    const today = () =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(f.now());
    beforeEach(async () => {
      f = await setup();
    });

    it('laisse passer une communication sans PII, ou vers le Québec', async () => {
      const ctx = f.context(['pv_head']);
      await expect(
        f.transferGuard.assertAllowed(ctx, {
          organizationId: f.organizations.outsideQuebec,
          containsPii: false,
          purpose,
        }),
      ).resolves.toEqual({});
      await expect(
        f.transferGuard.assertAllowed(ctx, {
          organizationId: f.organizations.inQuebec,
          containsPii: true,
          purpose,
        }),
      ).resolves.toBeDefined();
    });

    it('REQ-M0-058 : refuse des PII hors Québec sans autorisation valide', async () => {
      const ctx = f.context(['pv_head']);
      await expectBiovigilError(
        f.transferGuard.assertAllowed(ctx, {
          organizationId: f.organizations.outsideQuebec,
          containsPii: true,
          purpose,
        }),
        'TRANSFER_NOT_AUTHORIZED',
      );
      await expectBiovigilError(
        f.transferGuard.assertAllowed(ctx, {
          organizationId: syntheticUuid(0xfeed) as UUID,
          containsPii: true,
          purpose,
        }),
        'TRANSFER_NOT_AUTHORIZED',
      );
    });

    it('REQ-M0-058 : accepte avec une autorisation valide pour cette finalité, refuse une autre finalité ou après expiration', async () => {
      const ctx = f.context(['pv_head']);
      await f.authorizeTransfer(f.context(['qa']), {
        organizationId: f.organizations.outsideQuebec,
        destinationCountry: 'IN',
        purpose,
        efvpDocumentId: syntheticUuid(0xefe) as UUID,
        agreementDocumentId: syntheticUuid(0xa9e) as UUID,
        validFrom: today(),
        validTo: today(),
      });
      const ok = await f.transferGuard.assertAllowed(ctx, {
        organizationId: f.organizations.outsideQuebec,
        containsPii: true,
        purpose,
      });
      expect(ok.authorizationId).toBeDefined();
      await expectBiovigilError(
        f.transferGuard.assertAllowed(ctx, {
          organizationId: f.organizations.outsideQuebec,
          containsPii: true,
          purpose: 'Autre finalité',
        }),
        'TRANSFER_NOT_AUTHORIZED',
      );
      f.advanceClock(3 * 86_400_000);
      await expectBiovigilError(
        f.transferGuard.assertAllowed(ctx, {
          organizationId: f.organizations.outsideQuebec,
          containsPii: true,
          purpose,
        }),
        'TRANSFER_NOT_AUTHORIZED',
      );
    });
  });
}
