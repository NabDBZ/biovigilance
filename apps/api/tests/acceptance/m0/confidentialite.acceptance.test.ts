// Tests d'acceptation M0 — confidentialité et signaux Loi 25 (lot M0-53). Titres identiques à
// `confidentialite.feature`. Données 100 % synthétiques.
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SettingsRegistry, UUID } from '@biovigil/contracts';
import { BlindIndexer } from '@biovigil/security';
import { M4_ENTITY_TYPES } from '../../../src/m4-recalls/common/manifest.js';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import {
  PII_FLOWS,
  PRIVACY_INCIDENT_REGISTER_CLASS,
  PrivacySignalDetector,
  approveRetentionVersion,
  buildPiiInventory,
  buildPrivacyNotice,
  effectiveRules,
  findSubjectRecords,
  missingFlowEvidence,
  proposeRetentionVersion,
  retentionRulesCsv,
  seedPrivacyRetentionClasses,
} from '../../../src/m0-core/privacy/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../../../test/support/scratch-db.js';

describe('Fonctionnalité: Confidentialité et signaux Loi 25', () => {
  it("@REQ-M0-053 Scénario: Le responsable de la protection des RP est publié à partir d'un paramètre", () => {
    const setting: SettingsRegistry['privacy.officer'] = {
      personId: randomUUID() as UUID,
      publicContact: ' privacy@example.test ',
    };
    const n = buildPrivacyNotice(setting, { fullName: 'Personne Synthétique' });
    expect(n).toMatchObject({ configured: true, contact: 'privacy@example.test' });
    expect(n.title.fr).toMatch(/protection des renseignements personnels/);
    expect(n.title.en).toMatch(/personal information/);
    expect(buildPrivacyNotice(undefined, null)).toMatchObject({ configured: false, contact: null });
    expect(
      buildPrivacyNotice({ personId: randomUUID(), publicContact: '  ' }, null).configured,
    ).toBe(false);
  });

  it('@REQ-M0-054 Scénario: Règles de conservation versionnées et approuvées', () => {
    const v1 = {
      ...PRIVACY_INCIDENT_REGISTER_CLASS,
      approvedBy: randomUUID(),
      approvedAt: '2026-11-01T15:00:00.000Z',
    };
    // Demande de changement obligatoire, minimum légal respecté.
    expect(() => proposeRetentionVersion(v1, { durationYears: 7, changeRequestId: null })).toThrow(
      expect.objectContaining({ i18nKey: 'errors.retention.change_request_required' }),
    );
    expect(() =>
      proposeRetentionVersion(v1, { durationYears: 3, changeRequestId: randomUUID() }),
    ).toThrow(expect.objectContaining({ i18nKey: 'errors.retention.below_legal_minimum' }));
    const v2 = proposeRetentionVersion(v1, { durationYears: 7, changeRequestId: randomUUID() });
    expect(v2).toMatchObject({ version: 2, durationYears: 7, approvedAt: null });
    // Tant que la version 2 n'est pas approuvée, la version 1 reste en vigueur.
    expect(effectiveRules([v1, v2]).map((r) => r.version)).toEqual([1]);
    const approved = approveRetentionVersion(v2, randomUUID(), new Date('2027-01-05T15:00:00Z'));
    expect(effectiveRules([v1, approved])).toEqual([approved]);
    const csv = retentionRulesCsv([v1, approved]);
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv).toContain('PRIVACY_INCIDENT_REGISTER,2,');
  });

  it('@REQ-M0-055 Scénario: Inventaire des PII et des flux', () => {
    const inv = buildPiiInventory([...M0_MANIFEST.entityTypes, ...M4_ENTITY_TYPES]);
    expect(inv.length).toBeGreaterThan(2);
    expect(inv.every((e) => e.retentionClass.length > 0 && e.piiPaths.length > 0)).toBe(true);
    expect(inv.some((e) => e.module === 'm4' && e.entityType === 'complaint')).toBe(true);
    for (const f of PII_FLOWS.filter((x) => x.outsideQuebec)) {
      expect(f.requiredEvidence).toContain('efvp');
    }
    // Sans pièce, la mise en production est bloquée (voir M0-58) ; avec toutes, rien ne manque.
    const all = new Set(PII_FLOWS.flatMap((f) => f.requiredEvidence.map((e) => `${f.id}:${e}`)));
    expect(missingFlowEvidence(new Set()).length).toBe(all.size);
    expect(missingFlowEvidence(all)).toEqual([]);
  });

  it("@REQ-M0-056 Scénario: Signal d'incident de confidentialité potentiel", async () => {
    const published: unknown[] = [];
    const notes: unknown[] = [];
    const d = new PrivacySignalDetector(
      (p) => void published.push(p),
      (n) => void notes.push(n),
    );
    const user = randomUUID();
    const t0 = Date.parse('2027-03-02T15:00:00Z'); // 10 h HE : heures de travail
    let emitted: string[] = [];
    for (let i = 0; i < 21; i++) {
      emitted = emitted.concat(
        await d.observe({
          kind: 'unmask',
          userId: user,
          recordId: randomUUID(),
          at: new Date(t0 + i * 20_000),
        }),
      );
    }
    expect(emitted).toEqual(['mass_unmask']); // au 21e enregistrement seulement
    expect(published).toEqual([
      { signal: 'mass_unmask', userId: user, count: 21, windowMinutes: 10 },
    ]);
    // Notification au responsable : aucun identifiant de personne ni PII.
    expect(notes).toEqual([{ signal: 'mass_unmask', count: 21, windowMinutes: 10 }]);
    // 20 démasquages ou moins : aucun signal ; hors fenêtre : le compte repart.
    const d2 = new PrivacySignalDetector(
      () => undefined,
      () => undefined,
    );
    for (let i = 0; i < 20; i++) {
      expect(
        await d2.observe({
          kind: 'unmask',
          userId: user,
          recordId: randomUUID(),
          at: new Date(t0 + i),
        }),
      ).toEqual([]);
    }
    // Accès à 3 h HE : signal hors heures ; échecs de connexion répétés.
    const d3 = new PrivacySignalDetector(
      () => undefined,
      () => undefined,
    );
    expect(
      await d3.observe({ kind: 'pii_access', userId: user, at: new Date('2027-03-02T08:00:00Z') }),
    ).toEqual(['off_hours_access']);
    const fails: string[] = [];
    for (let i = 0; i < 6; i++)
      fails.push(
        ...(await d3.observe({ kind: 'failed_login', userId: user, at: new Date(t0 + i * 1000) })),
      );
    expect(fails).toEqual(['failed_logins']);
  });

  it('@REQ-M0-062 Scénario: Recherche par index aveugle pour une demande d’accès', () => {
    const indexer = new BlindIndexer(new Uint8Array(randomBytes(32)));
    const a = randomUUID();
    const records = [
      {
        entityType: 'complaint',
        entityId: a,
        bidx: { reporterEmail: indexer.compute('Marie.Tremblay@Example.test', 'reporterEmail') },
      },
      {
        entityType: 'complaint',
        entityId: randomUUID(),
        bidx: { reporterEmail: indexer.compute('autre@example.test', 'reporterEmail') },
      },
    ];
    // Normalisation : casse et espaces ignorés ; aucune valeur en clair dans les enregistrements.
    expect(
      findSubjectRecords(indexer, records, 'reporterEmail', '  marie.tremblay@example.test '),
    ).toEqual([{ entityType: 'complaint', entityId: a }]);
    expect(JSON.stringify(records)).not.toMatch(/tremblay/i);
    expect(findSubjectRecords(indexer, records, 'reporterEmail', 'inconnu@example.test')).toEqual(
      [],
    );
  });

  describe.skipIf(!hasDatabase)('classe en base', () => {
    let db: ScratchDb;
    beforeAll(async () => {
      db = await createScratchDb('privacy');
    });
    afterAll(async () => {
      await db?.prisma.$disconnect();
      await db?.drop();
    });

    it('@REQ-M0-057 Scénario: Classe de conservation du registre des incidents', async () => {
      expect(await seedPrivacyRetentionClasses(db.prisma)).toBe(1);
      expect(await seedPrivacyRetentionClasses(db.prisma)).toBe(0); // idempotent
      const row = await db.prisma.retentionClass.findUniqueOrThrow({
        where: { code: 'PRIVACY_INCIDENT_REGISTER' },
      });
      expect(row).toMatchObject({ durationYears: 5, legalBasis: 'RIC art. 8', approvedAt: null });
    });
  });
});
