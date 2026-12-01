/**
 * Contrats de `SettingsService` (REQ-M0-005, REQ-M0-014 ; `CLAUDE.md` §7) et de
 * `ReferentialService` (M0 §7.1.12).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  businessDaysFlagKey,
  coreReferentialUpdated,
  holidayExtensionFlagKey,
  type EventEnvelope,
  type UUID,
} from '@biovigil/contracts';
import {
  expectBiovigilError,
  expectRejection,
  type PlatformContractFixture,
  type PlatformFixtureFactory,
} from './fixture.js';

/** Suite de contrat des paramètres et des flags. */
export function describeSettingsContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — SettingsService (contrat)`, () => {
    let f: PlatformContractFixture;
    beforeEach(async () => {
      f = await setup();
    });

    it('REQ-M0-014 : paramètres par défaut prudents', async () => {
      expect(await f.settings.get('session.idle_timeout_minutes')).toBeLessThanOrEqual(15);
      expect(await f.settings.get('esign.max_auth_age_seconds')).toBeLessThanOrEqual(120);
      expect(await f.settings.get('deadlines.default_reminders')).toEqual(
        expect.arrayContaining(['P-5D', 'P-2D', 'P0D']),
      );
    });

    it('flags absents : valeur prudente (jours ouvrables et report désactivés, séparation des tâches activée, aucun courriel)', async () => {
      expect(await f.settings.flag(businessDaysFlagKey('M1_HC_SERIOUS_DOMESTIC_ADR_15D'))).toBe(
        false,
      );
      expect(await f.settings.flag(holidayExtensionFlagKey('M1_HC_SERIOUS_DOMESTIC_ADR_15D'))).toBe(
        false,
      );
      expect(await f.settings.flag('sod.author_cannot_review')).toBe(true);
      expect(await f.settings.flag('notifications.email_enabled')).toBe(false);
      expect(await f.settings.flag('synthetic.never_defined')).toBe(false);
    });

    it('REQ-M0-005 : une demande de changement exige la permission et un motif', async () => {
      const target = { kind: 'setting' as const, key: 'session.idle_timeout_minutes' };
      await expectBiovigilError(
        f.settings.proposeChange(f.context(['pv_specialist']), target, 10, 'Motif synthétique'),
        'FORBIDDEN',
      );
      await expectRejection(f.settings.proposeChange(f.context(['admin_system']), target, 10, ''));
      const { changeRequestId } = await f.settings.proposeChange(
        f.context(['admin_system']),
        target,
        10,
        'Motif synthétique',
      );
      expect(changeRequestId).toMatch(/^[0-9a-f-]{36}$/);
      // Une proposition ne s'applique pas sans approbation par une seconde personne.
      expect(await f.settings.get('session.idle_timeout_minutes')).not.toBe(10);
    });
  });
}

/** Suite de contrat des référentiels. */
export function describeReferentialsContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — ReferentialService (contrat)`, () => {
    let f: PlatformContractFixture;
    beforeEach(async () => {
      f = await setup();
    });

    it('retrouve une teneur par DIN ; un DIN inconnu donne `null`', async () => {
      const p = await f.referentials.findPresentationByDin(f.knownDin);
      expect(p?.din).toBe(f.knownDin);
      expect(await f.referentials.findPresentationByDin('99999999')).toBeNull();
    });

    it('signale un produit inconnu (NOT_FOUND) et lit une organisation', async () => {
      await expectBiovigilError(f.referentials.getProduct(randomUUID() as UUID), 'NOT_FOUND');
      const org = await f.referentials.getOrganization(f.organizations.inQuebec);
      expect(org.id).toBe(f.organizations.inQuebec);
    });

    it('écriture : permission, validation, motif pour une modification, événement `core.referential.updated`', async () => {
      const received: EventEnvelope<string, unknown>[] = [];
      f.events.subscribe('m1.contract_referential_probe', coreReferentialUpdated, async (e) => {
        received.push(e);
      });
      const substance = {
        innFr: 'contractamine',
        innEn: 'contractamine',
        rsdSchedule: 'none',
        symbol: 'none',
      };
      await expectBiovigilError(
        f.referentials.upsert(f.context(['pv_specialist']), 'substance', substance),
        'FORBIDDEN',
      );
      await expectBiovigilError(
        f.referentials.upsert(f.context(['qa']), 'substance', {
          ...substance,
          rsdSchedule: 'bogus',
        }),
        'VALIDATION',
      );
      const { id } = await f.referentials.upsert(f.context(['qa']), 'substance', substance);
      await expectBiovigilError(
        f.referentials.upsert(f.context(['qa']), 'substance', {
          ...substance,
          id,
          innEn: 'contractamine b',
        }),
        'REASON_REQUIRED',
      );
      await f.referentials.upsert(
        f.context(['qa']),
        'substance',
        { ...substance, id, innEn: 'contractamine b' },
        'Correction synthétique',
      );
      await f.deliverEvents();
      const forId = received.filter((e) => (e.payload as { id: string }).id === id);
      expect(forId).toHaveLength(2);
      expect((forId[1]!.payload as { changedPaths: string[] }).changedPaths).toEqual(['innEn']);
    });
  });
}
