import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HC_PROFILE,
  HcConfigError,
  applyHcProfile,
  buildHcMessage,
  checkHcRules,
  loadHcProfileConfig,
} from '../src/regions/hc/index.js';
import { serializeR2, dateFormat } from '../src/r2/serializer/index.js';
import {
  R2_MAPPING_STATUS,
  projectToR2,
  r2Ts,
  invert,
  OUTCOME_R3_TO_R2,
} from '../src/r2/mapping.js';
import {
  XmllintUnavailableError,
  validateDtd,
  xmllintAvailable,
} from '../src/validation/dtd/validate.js';
import { PACKAGE_ROOT, testOnlyXsdProvider } from '../src/validation/index.js';
import { IcsrSchema } from '../src/model/index.js';
import { kids, parseXml, path, text } from '../src/xml/parser.js';
import { syntheticBatch, syntheticIcsr } from './support/synthetic.js';
import { richIcsr } from './support/rich.js';

const TEST_DTD = {
  id: 'biovigil-test-only-ichicsr',
  official: false,
  contents: readFileSync(
    join(PACKAGE_ROOT, 'schemas', 'test-only', 'BIOVIGIL-TEST-ONLY-minimal-ichicsr.dtd'),
    'utf8',
  ),
};
const HAS_XMLLINT = await xmllintAvailable();
const CFG = loadHcProfileConfig({ HC_CV_SENDER_ID: 'SYNTH-BIOMED', HC_CV_RECEIVER_ID: 'SYNTH-HC' });
const REQ = (icsr = syntheticIcsr()) => ({
  icsr,
  batchNumber: 'SYNTH-B-1',
  messageNumber: 'SYNTH-M-1',
  generatedAt: '20270310150000+0000',
});

describe('configuration du profil Santé Canada (valeurs prudentes)', () => {
  it('REQ-M1-019 / QO-01 : HC_CV_FORMAT = R2 par défaut, profil provisoire', () => {
    expect(DEFAULT_HC_PROFILE.HC_CV_FORMAT).toBe('R2');
    expect(DEFAULT_HC_PROFILE.HC_REGIONAL_PROFILE).toBe('hc-cv-r2@draft');
    expect(DEFAULT_HC_PROFILE.TRANSMIT_REPORTER_IDENTITY_TO_HC).toBe(false);
    expect(DEFAULT_HC_PROFILE.TRANSMIT_PATIENT_DOB_TO_HC).toBe(false);
    expect(DEFAULT_HC_PROFILE.FLAG_LIT_ATTACH).toBe(false);
    expect(DEFAULT_HC_PROFILE.HC_CV_ATTACHMENTS_ALLOWED).toBe(false);
    expect(DEFAULT_HC_PROFILE.HC_EDQM_TERMS_ENABLED).toBe(false);
    expect(DEFAULT_HC_PROFILE.HC_CV_SENDER_ID).toBeUndefined();
  });

  it('refuse une valeur invalide sans la révéler', () => {
    try {
      loadHcProfileConfig({ HC_CV_FORMAT: 'SYNTH-R9' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(HcConfigError);
      expect(String(e)).toContain('HC_CV_FORMAT');
      expect(String(e)).not.toContain('SYNTH-R9');
    }
  });
});

describe('minimisation (Loi 25, QO-07, QO-02, QO-10)', () => {
  it('QO-07 : identité du déclarant et date de naissance masquées (MSK), âge transmis', () => {
    const i = richIcsr();
    i.d.birthDate = '19850101';
    i.d.parent = { birthDate: '19600101', sex: '2' };
    const { icsr } = applyHcProfile(i);
    const p = icsr.c.primarySources[0]!;
    expect(p.givenName).toEqual({ nullFlavor: 'MSK' });
    expect(p.familyName).toEqual({ nullFlavor: 'MSK' });
    expect(p.street).toEqual({ nullFlavor: 'MSK' });
    expect(p.country).toBe('CA');
    expect(p.qualification).toBe('2');
    expect(icsr.d.birthDate).toEqual({ nullFlavor: 'MSK' });
    expect(icsr.d.parent?.birthDate).toEqual({ nullFlavor: 'MSK' });
    expect(icsr.d.ageAtOnset).toEqual({ value: 42, unit: 'a' });
    const xml = JSON.stringify(icsr);
    for (const canary of ['"SYNTH-A"', '"SYNTH-C"', '1 SYNTH St', '19850101'])
      expect(xml).not.toContain(canary);
  });

  it('indicateurs activés : identité et date de naissance transmises', () => {
    const cfg = loadHcProfileConfig({
      TRANSMIT_REPORTER_IDENTITY_TO_HC: 'true',
      TRANSMIT_PATIENT_DOB_TO_HC: 'true',
    });
    const i = richIcsr();
    i.d.birthDate = '19850101';
    const { icsr } = applyHcProfile(i, cfg);
    expect(icsr.c.primarySources[0]?.givenName).toBe('SYNTH-A');
    expect(icsr.d.birthDate).toBe('19850101');
  });

  it('D.1 absent → MSK ; pièces jointes, articles et termes EDQM retirés par défaut', () => {
    const i = richIcsr();
    i.d.name = undefined;
    i.c.literature = [
      { reference: 'SYNTH', document: { mediaType: 'application/pdf', base64: 'AA==' } },
    ];
    i.g[0]!.dosages![1]!.doseFormTermId = 'SYNTH-EDQM';
    const { icsr, issues } = applyHcProfile(i);
    expect(icsr.d.name).toEqual({ nullFlavor: 'MSK' });
    expect(icsr.c.documents.every((d) => d.attachment === undefined)).toBe(true);
    expect(icsr.c.literature[0]?.document).toBeUndefined();
    expect(icsr.g[0]?.dosages[1]?.routeTermId).toBeUndefined();
    expect(issues.map((x) => x.ruleId)).toContain('HC-005');
    const keep = applyHcProfile(
      i,
      loadHcProfileConfig({
        FLAG_LIT_ATTACH: 'true',
        HC_CV_ATTACHMENTS_ALLOWED: 'true',
        HC_EDQM_TERMS_ENABLED: 'true',
      }),
    );
    expect(keep.icsr.c.literature[0]?.document).toBeDefined();
    expect(keep.icsr.c.documents[0]?.attachment).toBeDefined();
    expect(keep.icsr.g[0]?.dosages[1]?.doseFormTermId).toBe('SYNTH-EDQM');
  });

  it('règles HC : C.1.1, identifiants BGRPC, profil provisoire, résumé français', () => {
    const i = IcsrSchema.parse(syntheticIcsr());
    expect(checkHcRules(i, CFG).map((x) => x.ruleId)).toEqual(['HC-003']);
    i.c.safetyReportId = 'CA-OTHER-1';
    i.h.summaries = [];
    const ids = checkHcRules(i, DEFAULT_HC_PROFILE).map((x) => x.ruleId);
    expect(ids).toEqual(['HC-001', 'HC-002', 'HC-003', 'HC-004']);
    expect(
      checkHcRules(
        i,
        loadHcProfileConfig({
          HC_REQUIRE_FR_SUMMARY: 'false',
          HC_REGIONAL_PROFILE: 'hc-cv-r2@1.0',
        }),
      ).map((x) => x.ruleId),
    ).toEqual(['HC-001', 'HC-002']);
  });
});

describe('génération pour HC_CV', () => {
  it('QO-01 : sans identifiants BGRPC, la génération est bloquée (validation_failed)', async () => {
    const r = await buildHcMessage(REQ());
    expect(r.xml).toBeUndefined();
    expect(r.report.issues.map((x) => x.ruleId)).toContain('HC-002');
  });

  it('REQ-M1-019 : repli E2B(R2) — critères de gravité regroupés au niveau du cas', async () => {
    const i = richIcsr();
    i.e[1]!.seriousness = { death: true };
    const r = await buildHcMessage(REQ(i), CFG, {
      r2Validator: HAS_XMLLINT ? (xml) => validateDtd(xml, TEST_DTD) : undefined,
    });
    expect(r.format).toBe('R2');
    expect(r.report.valid).toBe(true);
    const root = parseXml(r.xml!);
    expect(root.name).toBe('ichicsr');
    const sr = kids(root, 'safetyreport')[0];
    expect(text(path(sr, 'serious'))).toBe('1');
    expect(text(path(sr, 'seriousnessdeath'))).toBe('1');
    expect(text(path(sr, 'seriousnesshospitalization'))).toBe('1');
    expect(text(path(sr, 'seriousnessdisabling'))).toBe('2');
    expect(kids(path(sr, 'patient'), 'reaction')).toHaveLength(2);
    // Minimisation : aucun nom de déclarant ; aucun élément de seriousness dans <reaction>.
    expect(r.xml).not.toContain('SYNTH-A');
    expect(r.xml).not.toContain('<reportergivename>');
    expect(r.report.issues.map((x) => x.ruleId)).toEqual(
      expect.arrayContaining([
        HAS_XMLLINT ? 'DTD-NOT-OFFICIAL' : 'R2-DTD-NOT-VALIDATED',
        'R2-CONV-SUMMARY',
        'HC-003',
      ]),
    );
  });

  it('R2 sans validateur DTD : avertissement explicite', async () => {
    const r = await buildHcMessage(REQ(), CFG);
    expect(r.report.issues.map((x) => x.ruleId)).toContain('R2-DTD-NOT-VALIDATED');
    expect(r.xml).toBeDefined();
  });

  it('REQ-M1-037 : message R3 pour un cas grave canadien (C.1.1 ^CA-BIOMED-[0-9]{10}$)', async () => {
    const cfg = loadHcProfileConfig({
      HC_CV_FORMAT: 'R3',
      HC_REGIONAL_PROFILE: 'hc-cv-r3@draft',
      HC_CV_SENDER_ID: 'SYNTH-BIOMED',
      HC_CV_RECEIVER_ID: 'SYNTH-HC',
    });
    const r = await buildHcMessage(REQ(), cfg, { xsd: testOnlyXsdProvider() });
    expect(r.format).toBe('R3');
    expect(r.report.valid).toBe(true);
    expect(r.xml).toMatch(/extension="CA-BIOMED-[0-9]{10}"/);
    expect(r.xml).toContain('<name nullFlavor="MSK"/>'.replace('name', 'given'));
    const noXsd = await buildHcMessage(REQ(), cfg);
    expect(noXsd.xml).toBeUndefined();
    expect(noXsd.report.issues.map((x) => x.ruleId)).toContain('XSD-MISSING');
  });

  it('entrée invalide : rapport de schéma', async () => {
    const r = await buildHcMessage({ ...REQ(), icsr: { ...syntheticIcsr(), e: [] } }, CFG);
    expect(r.report.issues[0]?.ruleId).toBe('BV-SCHEMA');
    const r2 = await buildHcMessage({ ...REQ(), batchNumber: '' }, CFG);
    expect(r2.report.issues[0]?.ruleId).toBe('BV-SCHEMA');
    const i = syntheticIcsr();
    i.h.narrative = '';
    expect((await buildHcMessage(REQ(i), CFG)).report.issues.map((x) => x.ruleId)).toContain(
      'BV-H-001',
    );
  });
});

describe('sérialiseur E2B(R2) et projection', () => {
  it('la correspondance R2 est signalée « à confirmer »', () => {
    expect(R2_MAPPING_STATUS).toBe('a-confirmer');
  });

  it('§10.1 : conversions de codes (issue 0 → 6, mesure 0 → 5 et 9 → 6, âge UCUM → 800-805)', () => {
    const i = richIcsr();
    i.g[0]!.actionTaken = '9';
    const { xml } = serializeR2(syntheticBatch(i));
    const sr = kids(parseXml(xml), 'safetyreport')[0];
    const reactions = kids(path(sr, 'patient'), 'reaction');
    expect(text(path(reactions[1], 'reactionoutcome'))).toBe('6');
    expect(text(path(sr, 'patient', 'patientonsetageunit'))).toBe('801');
    expect(text(path(sr, 'patient', 'drug', 'actiondrug'))).toBe('6');
    expect(invert(OUTCOME_R3_TO_R2)['6']).toBe('0');
  });

  it('pertes signalées : amendement, rôle 4, posologies multiples, G.k.10.r en texte', () => {
    const i = richIcsr();
    i.g[1]!.role = '4';
    i.c.sender.type = '7';
    i.d.ageGroup = '0';
    i.c.firstSender = '1';
    i.c.fulfilExpeditedCriteria = { nullFlavor: 'NI' };
    i.h.senderDiagnoses!.push({ version: '29.1', code: '19999000' });
    i.c.literature = [
      { reference: 'SYNTH', document: { mediaType: 'application/pdf', base64: 'AA==' } },
      { reference: 'SYNTH-2' },
      { reference: 'SYNTH-3' },
    ];
    const { batch, warnings } = projectToR2(syntheticBatch(i));
    const ids = warnings.map((w) => w.ruleId);
    for (const id of [
      'R2-CONV-AMENDMENT',
      'R2-CONV-ROLE',
      'R2-CONV-DOSAGE',
      'R2-CONV-SENDER-TYPE',
      'R2-CONV-AGE-GROUP',
      'R2-CONV-FIRST-SENDER',
      'R2-CONV-NULLFLAVOR',
      'R2-CONV-DIAGNOSIS',
      'R2-CONV-ATTACHMENT',
      'R2-CONV-STUDY',
      'R2-CONV-TRANSLATION',
      'R2-CONV-UNIT',
      'R2-CONV-ROUTE',
    ]) {
      expect(ids, id).toContain(id);
    }
    const icsr = batch.messages[0]!.icsr;
    expect(icsr.g).toHaveLength(3); // 2 posologies + 1
    expect(icsr.g[0]?.additionalInfoText).toContain('G.k.10.r: 2, 9');
    expect(icsr.g[2]?.additionalInfoText).toContain('Drug not administered');
    expect(icsr.c.nullificationAmendment).toBeUndefined();
    expect(warnings.every((w) => w.severity === 'warning')).toBe(true);
    const { xml } = serializeR2(syntheticBatch(i));
    expect(kids(kids(parseXml(xml), 'safetyreport')[0], 'primarysource')).toHaveLength(3);
  });

  it('formats de date R2 et normalisation des TS', () => {
    expect(dateFormat('2027')).toBe('602');
    expect(dateFormat('202703')).toBe('610');
    expect(dateFormat('20270302')).toBe('102');
    expect(dateFormat('20270302101010')).toBe('204');
    expect(r2Ts('202703021015-0500')).toBe('20270302151500+0000');
    expect(r2Ts('2027030')).toBe('2027030'.slice(0, 8));
    expect(r2Ts(undefined)).toBeUndefined();
  });

  it('xmllint absent : erreur explicite', async () => {
    await expect(validateDtd('<a/>', TEST_DTD, 'synth-no-such-xmllint')).rejects.toThrow(
      XmllintUnavailableError,
    );
    expect(await xmllintAvailable('synth-no-such-xmllint')).toBe(false);
  });

  it.skipIf(!HAS_XMLLINT)(
    'la DTD de test rejette un élément inconnu (mécanisme de validation DTD)',
    async () => {
      const { xml } = serializeR2(syntheticBatch());
      const r = await validateDtd(
        xml.replace('<safetyreportid>', '<synthunknown/><safetyreportid>'),
        TEST_DTD,
      );
      expect(r.valid).toBe(false);
      expect(r.issues[0]?.ruleId).toBe('DTD-TEST-ONLY');
      const ok = await validateDtd(xml, { ...TEST_DTD, official: true });
      expect(ok.issues).toEqual([]);
      const broken = await validateDtd('<ichicsr', TEST_DTD);
      expect(broken.valid).toBe(false);
    },
  );
});
