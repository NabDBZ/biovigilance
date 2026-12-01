// Connecteurs de réception (lot M1-16) : `connecteurs.feature`. Données 100 % synthétiques.
import { readFileSync } from 'node:fs';
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  IntakeConnectors,
  InMemoryCvExtractIndex,
  type ImportFileSource,
} from '../../../src/m1-icsr/intake/connectors/connectors.service.js';
import { parseCvAerNumbers } from '../../../src/m1-icsr/intake/connectors/cv-extract.js';
import { handleConnectorEvent } from '../../../src/m1-icsr/intake/connectors/connectors.providers.js';
import {
  FULL_DESCRIPTORS,
  criteriaAt,
  caseWithSections,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

const FIXTURE = new URL(
  '../../../../../packages/e2b/fixtures/synthetic/01-grave-ca-initial.r3.xml',
  import.meta.url,
);
const FILE = '019acb00-0000-7000-9000-0000000f1001' as UUID;
const PARTNER = '019acb00-0000-7000-9000-0000000b3001' as UUID;

function bed(opts: { cv?: boolean } = {}) {
  const t = createM1TestBed();
  const files: ImportFileSource = {
    async read() {
      return new Uint8Array(readFileSync(FIXTURE));
    },
  };
  const cvIndex = opts.cv ? new InMemoryCvExtractIndex() : undefined;
  const c = new IntakeConnectors(t.platform, t.intakes, t.repo, {
    files,
    ...(cvIndex ? { cvIndex } : {}),
    flags: t.flags,
  });
  return { t, c, cvIndex };
}

describe('Connecteurs de réception (M1-16)', () => {
  it('@REQ-M1-041 Scénario: plainte qualité de M4 — un seul intake, même livré deux fois', async () => {
    const { t, c } = bed();
    const system = t.core.context({ actor: { kind: 'system', roles: [] } });
    const payload = {
      complaintId: '019acb00-0000-7000-9000-0000000f2001',
      number: 'BIO-CMP-2027-000012',
      receivedAt: '2027-03-04T13:00:00.000Z',
      productPresentationId: '019acb00-0000-7000-9000-0000000c5002',
    };
    for (let i = 0; i < 2; i++) {
      expect(
        await handleConnectorEvent(c, system, 'supply.complaint.adverse_event_detected', payload),
      ).toBe(true);
    }
    const all = await t.repo.listIntakes({ channel: ['quality_complaint'] });
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      status: 'received',
      receivedAt: '2027-03-04T13:00:00.000Z',
      externalRefType: 'm4_complaint',
    });
    expect(await handleConnectorEvent(c, system, 'core.deadline.missed', {})).toBe(false);
  });

  it('@REQ-M1-017 @REQ-M1-013 Scénario: import E2B partenaire, rejoué sans doublon, sans PII dans le rapport', async () => {
    const { t, c } = bed();
    const ctx = t.as('pv_specialist');
    const a = await c.importE2b(ctx, { fileId: FILE, partnerId: PARTNER });
    expect(a).toMatchObject({ format: 'R3', messageCount: 1 });
    expect(a.intakes).toHaveLength(1);
    const b = await c.importE2b(ctx, { fileId: FILE, partnerId: PARTNER });
    expect(b.intakes[0]?.id).toBe(a.intakes[0]?.id);
    expect(await t.repo.listIntakes({ channel: ['partner'] })).toHaveLength(1);
    const intake = await t.intakes.require(a.intakes[0]!.id as UUID);
    expect(intake).toMatchObject({
      channel: 'partner',
      status: 'received',
      externalRefType: 'partner_case',
    });
    // Le texte reçu est chiffré : jamais en clair dans l'enregistrement.
    expect(JSON.stringify(intake)).not.toContain('reaction:');
    // Fichier illisible : rapport d'erreur, aucun intake, aucune exception.
    const bad = new IntakeConnectors(t.platform, t.intakes, t.repo, {
      files: { read: async () => new TextEncoder().encode('<x>') },
      flags: t.flags,
    });
    const r = await bad.importE2b(ctx, { fileId: FILE, partnerId: PARTNER });
    expect(r.intakes).toHaveLength(0);
    expect(r.issues.some((i) => i.severity === 'error')).toBe(true);
    // CIOMS : pièce + champs saisis.
    const cioms = await c.importCioms(ctx, {
      fileId: FILE,
      receivedAt: '2027-03-04T13:00:00Z',
      externalRef: 'SYNTH-CIOMS-1',
    });
    expect(cioms.intakeNumber).toMatch(/^BIO-INT-/);
    await expect(
      c.importE2b(t.as('qa'), { fileId: FILE, partnerId: PARTNER }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('@REQ-M1-009 Scénario: un cas trouvé sur les médias sociaux est évalué comme les autres', async () => {
    const { t } = bed();
    const ctx = t.as('pv_specialist');
    const { id } = await t.intakes.submit(ctx, {
      channel: 'social_media',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH publication publique signalant une somnolence',
    });
    // Sans critère de patient identifiable : incomplet, comme pour toute source.
    const bad = await t.intakes.checkValidity(ctx, id, {
      criteria: {
        ...criteriaAt('2027-03-04T14:00:00Z'),
        patient: { met: false },
      },
      descriptors: FULL_DESCRIPTORS,
    });
    expect(bad).toMatchObject({ status: 'incomplete', missing: ['patient'] });
    const ok = await t.intakes.checkValidity(ctx, id, {
      criteria: criteriaAt('2027-03-04T14:00:00Z'),
      descriptors: FULL_DESCRIPTORS,
    });
    expect(ok.status).toBe('valid');
    expect((await t.intakes.require(id)).sourceNature).toBe('unsolicited');
  });

  it('@REQ-M1-012 Scénario: extrait Canada Vigilance facultatif — désactivé sans index, jamais de cas créé', async () => {
    expect(parseCvAerNumbers('AER_NO;date\nA-1;2027\nA-2;2027\nA-1;2027')).toEqual(['A-1', 'A-2']);
    expect(parseCvAerNumbers('x,y\n1,2')).toEqual([]);
    const off = bed();
    const system = off.t.core.context({ actor: { kind: 'system', roles: [] } });
    const payload = {
      runId: '019acb00-0000-7000-9000-0000000f3001',
      coverageTo: '2027-02-28',
      objectKey: 'regwatch/cv/extract.csv',
    };
    expect(
      await handleConnectorEvent(off.c, system, 'regwatch.cv_extract.loaded', payload, async () => [
        'SYNTH-AER-9',
      ]),
    ).toBe(true);
    expect(await off.c.knownInCanadaVigilance('SYNTH-AER-9')).toBe(false);

    const on = bed({ cv: true });
    const sys2 = on.t.core.context({ actor: { kind: 'system', roles: [] } });
    await handleConnectorEvent(on.c, sys2, 'regwatch.cv_extract.loaded', payload, async () => [
      'SYNTH-AER-9',
      'SYNTH-AER-10',
    ]);
    expect(await on.cvIndex!.count()).toBe(2);
    expect(await on.c.knownInCanadaVigilance('SYNTH-AER-9')).toBe(true);
    // L'extrait ne crée ni intake ni cas.
    expect(await on.t.repo.listIntakes()).toHaveLength(0);
    expect(await on.t.repo.listCases()).toHaveLength(0);
    // Drapeau désactivé : rien n'est importé.
    on.t.flagSource.set('CV_DB_IMPORT_ENABLED', false);
    const r = await on.c.onCvExtract(
      sys2,
      { runId: payload.runId as UUID, coverageTo: '2027-03-31' },
      ['X'],
    );
    expect(r.status).toBe('disabled');
  });

  it('@REQ-M1-036 Scénario: un cas reçu d’un hôpital est un cas spontané ordinaire', async () => {
    const { t } = bed();
    const st = await caseWithSections(t, undefined, {
      channel: 'hospital',
      receivedAt: '2027-03-04T14:00:00Z',
    });
    expect(st.case).toMatchObject({ reportType: 'spontaneous', sourceNature: 'unsolicited' });
    // Même jour 0 que tout cas : réception, et échéance de 15 jours civils (règle de M1 inchangée).
    expect(st.case.day0At).toBe('2027-03-04T14:00:00.000Z');
    const intake = (await t.repo.listIntakesForCase(st.case.id))[0];
    expect(intake?.channel).toBe('hospital');
  });
});
