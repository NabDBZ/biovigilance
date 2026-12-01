// M1-03 : chiffrement aller-retour, index aveugles, masquage (CLAUDE.md §2, Loi 25).
// Données synthétiques : les valeurs PII sont des canaris « SYNTHCANARY… ».
import { asUuid } from '@biovigil/contracts';
import { createInMemoryCore } from '@biovigil/testing';
import { M1_MANIFEST } from '@biovigil/contracts/m1';
import { describe, expect, it } from 'vitest';
import {
  IcsrPiiCodec,
  caseScope,
  normalizeInitials,
  normalizeIsoDate,
  normalizeName,
} from './index.js';
import { containsCanary, dump } from '../test-support/canary.js';

const CASE = asUuid('019acb00-0000-7000-9000-00000000c001');

function setup() {
  const core = createInMemoryCore({ manifests: [M1_MANIFEST], actor: { roles: ['pv_head'] } });
  return { core, codec: new IcsrPiiCodec(core.pii) };
}

describe('M1-03 codec PII', () => {
  it('chiffre puis déchiffre un patient (aller-retour) et audite chaque déchiffrement', async () => {
    const { core, codec } = setup();
    const enc = await codec.encryptPatient(CASE, {
      initials: 'SYNTHCANARY-JD',
      birthDate: '1980-05-03',
      recordNumbers: [{ kind: 'hospital', value: 'SYNTHCANARY-MRN-1' }],
    });
    expect(enc.hasRecordNumber).toBe(true);
    expect(enc.lastMenstrualDate).toBeNull();
    for (const bytes of [enc.initials, enc.birthDate, enc.recordNumbers]) {
      expect(Buffer.from(bytes!).toString('utf8')).not.toContain('SYNTHCANARY');
    }
    const ctx = core.context({ actor: { roles: ['pv_head'] } });
    await expect(codec.decrypt(ctx, caseScope(CASE), enc.initials, 'e2b_generation')).resolves.toBe(
      'SYNTHCANARY-JD',
    );
    const numbers = await codec.decrypt(ctx, caseScope(CASE), enc.recordNumbers, 'export');
    expect(JSON.parse(numbers!)).toEqual([{ kind: 'hospital', value: 'SYNTHCANARY-MRN-1' }]);
    const views = core.audit.all().filter((e) => e.action === 'view_pii');
    expect(views).toHaveLength(2);
    expect(containsCanary(core.audit.all())).toBe(false);
  });

  it('chiffre un déclarant ; la vue masquée ne révèle que la présence des champs', async () => {
    const { codec } = setup();
    const enc = await codec.encryptReporter(CASE, {
      givenName: 'SYNTHCANARY Élise',
      familyName: 'Tremblay-Synth',
      email: 'synth@exemple.test',
    });
    expect(enc.nameHmac).toMatch(/^[0-9a-f]{64}$/);
    expect(enc.phone).toBeNull();
    const masked = codec.maskedReporter(enc);
    expect(Object.keys(masked).sort()).toEqual(['email', 'familyName', 'givenName']);
    expect(JSON.stringify(masked)).not.toMatch(/SYNTH|Tremblay|exemple/);
  });

  it('produit le même index aveugle après normalisation (doublons) et des index distincts par champ', async () => {
    const { codec } = setup();
    expect(codec.blind.patientInitials('j.-p.')).toBe(codec.blind.patientInitials('JP'));
    expect(codec.blind.patientBirthDate('1980-5-3')).toBe(
      codec.blind.patientBirthDate('1980-05-03'),
    );
    expect(codec.blind.reporterName('Élise', 'Tremblay')).toBe(
      codec.blind.reporterName('elise', 'TREMBLAY '),
    );
    expect(codec.blind.patientInitials('JP')).not.toBe(codec.blind.reporterName('JP', ''));
    expect(codec.blind.patientInitials('..')).toBeNull();
    expect(codec.blind.patientBirthDate(undefined)).toBeNull();
  });

  it('normalise initiales, noms et dates partielles ; refuse une date invalide sans la citer', () => {
    expect(normalizeInitials('é.-l. ')).toBe('EL');
    expect(normalizeName("  D'Amour--Lévesque ")).toBe('d amour levesque');
    expect(normalizeIsoDate('1980')).toBe('1980');
    expect(normalizeIsoDate('1980-7')).toBe('1980-07');
    let message = '';
    try {
      normalizeIsoDate('1980-13-01');
    } catch (e) {
      message = dump(e);
    }
    expect(message).toContain('m1.errors.pii.bad_date_format');
    expect(message).not.toContain('1980');
    expect(() => normalizeIsoDate('03/05/1980')).toThrow();
    expect(() => normalizeIsoDate('1980-02-32')).toThrow();
  });

  it("chiffre le texte libre d'un intake dans la portée de l'intake", async () => {
    const { core, codec } = setup();
    const id = asUuid('019acb00-0000-7000-9000-00000000a001');
    const enc = await codec.encryptIntakeSummary(id, 'SYNTHCANARY texte libre');
    expect(await codec.encryptIntakeSummary(id, '')).toBeNull();
    const ctx = core.context({ actor: { roles: ['pv_head'] } });
    await expect(
      codec.decrypt(ctx, { module: 'm1', type: 'icsr_intake', id }, enc, 'export'),
    ).resolves.toBe('SYNTHCANARY texte libre');
    await expect(codec.decrypt(ctx, caseScope(CASE), enc, 'export')).rejects.toThrow();
  });
});
