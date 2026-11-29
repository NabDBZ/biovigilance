// M1-24 : récit — gabarit versionné EN (H.1) / FR (H.5.r), brouillon depuis les champs
// structurés, détecteur de PII, version et audit. QO-08, REQ-M1-037. Données synthétiques.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PII_CANARY, containsCanary } from '../test-support/canary.js';
import {
  caseWithSections,
  fullSections,
  signVersion,
  toMedicalReview,
} from '../test-support/cases.js';
import { createMeddraTestBed, meddraSections } from '../test-support/meddra.js';
import { createM1TestBed } from '../test-support/setup.js';
import { NarrativeService, meddraNamer } from './narrative.service.js';
import { detectNarrativePii } from './pii-detector.js';
import {
  NARRATIVE_TEMPLATE_EN,
  NARRATIVE_TEMPLATE_FR,
  NARRATIVE_TEMPLATE_VERSION,
  fill,
} from './template.js';

const C = PII_CANARY;

function narrativeBed() {
  const t = createMeddraTestBed('2026-09-10T15:00:00Z');
  const narrative = new NarrativeService(t.platform, t.cases, t.codec, meddraNamer(t.meddraStore));
  return { ...t, narrative };
}

async function synthCase(t: ReturnType<typeof narrativeBed>) {
  await t.loadSynthetic('29.1');
  return caseWithSections(t, meddraSections('29.1'), {
    receivedAt: '2026-09-10T13:00:00Z' as never,
  });
}

describe('M1-24 détecteur de PII', () => {
  it('repère courriel, téléphone, code postal, NAM, NAS, date de naissance et valeurs connues, sans la valeur', () => {
    const text = [
      'Contact synth@exemple.test or (514) 555-0100 / 555-0199.',
      'Lives near H2X 1Y4. Card ABCD 1234 5678. SIN 123 456 789.',
      'Born on a Tuesday; date de naissance inconnue.',
      'Reported by Dr Tremblay-Synth.',
    ].join('\n');
    const f = detectNarrativePii(text, ['Tremblay-Synth', 'Jo']);
    expect(f.map((x) => x.kind)).toEqual([
      'email',
      'phone',
      'phone',
      'postal_code',
      'health_card',
      'social_insurance',
      'date_of_birth',
      'date_of_birth',
      'known_identifier',
    ]);
    expect(JSON.stringify(f)).not.toContain('Tremblay');
  });

  it('ne signale pas les codes MedDRA, les dates ISO, les DIN ni les lots', () => {
    expect(
      detectNarrativePii(
        'Event 1: SYNTH Drowsiness (MedDRA 29.1, LLT 19999101), onset 2027-03-04; DIN 00000001; lot SYNTH-LOT-01.',
        [],
      ),
    ).toEqual([]);
  });
});

describe('M1-24 gabarit et brouillon', () => {
  it('brouillon H.1 en anglais et H.5.r en français depuis les champs structurés, sans PII', async () => {
    const t = narrativeBed();
    const st = await synthCase(t);
    const d = await t.narrative.draft(t.as('pv_specialist'), st.case.id, 1);
    expect(d.templateVersion).toBe(NARRATIVE_TEMPLATE_VERSION);
    expect(d.narrativeEn.split('\n')).toEqual([
      'This spontaneous case was reported by a physician in CA. Biomed first became aware of the case on 2026-09-10.',
      'Patient: sex female, age 54 years.',
      'Suspect product 1: SYNTH Bio-Oxycodone, indication SYNTH Drug ineffective.',
      'Event 1: SYNTH Feeling drowsy (MedDRA 29.1, LLT 19999102), onset unknown; caused or prolonged hospitalisation; outcome: unknown.',
      'Event 2: SYNTH Head pain (MedDRA 29.1, LLT 19999105), onset unknown; non-serious; outcome: unknown.',
      `Draft narrative generated from structured data (template ${NARRATIVE_TEMPLATE_VERSION}); to be reviewed and completed by the pharmacovigilance specialist.`,
    ]);
    expect(d.narrativeFr).toContain('Patient : sexe féminin, âge 54 ans.');
    expect(d.narrativeFr).toContain('Effet 2 : Synth mal de tête (MedDRA 29.1, LLT 19999105)');
    expect(d.narrativeFr).toContain('a entraîné ou prolongé une hospitalisation');
    expect(d.piiFindings).toEqual({ en: [], fr: [] });
    expect(containsCanary(d)).toBe(false);
  });

  it('repli sur le code du LLT sans dépôt MedDRA ; causalité et mention « marque non identifiée » reprises', async () => {
    const t = createM1TestBed();
    const narrative = new NarrativeService(t.platform, t.cases, t.codec);
    const st = await caseWithSections(
      t,
      fullSections({
        narrative: {
          narrativeEn:
            'The brand of the suspect product could not be identified; the case is presumed to concern the Biomed product.',
        },
      }),
    );
    await t.core.transactions.run(t.as('medical_reviewer'), async (tctx) => {
      const cur = await t.cases.state(st.case.id);
      await t.cases.saveDerived(
        tctx,
        cur,
        {
          ...cur.sections,
          causalities: [
            {
              productSeq: 1,
              reactionSeq: 1,
              source: 'company',
              method: 'who_umc',
              result: 'possible',
              reasonablePossibility: true,
            },
          ],
        },
        {},
      );
    });
    const d = await narrative.draft(t.as('medical_reviewer'), st.case.id, 1);
    expect(d.narrativeEn).toContain('Event 1: LLT ');
    expect(d.narrativeEn).toContain(
      'Causality assessment (who_umc, company) for product 1 and event 1: possible.',
    );
    expect(d.narrativeEn).toContain('could not be identified');
    await expect(narrative.draft(t.as('employee'), st.case.id, 1)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('les gabarits docs/templates/m1/narrative.{en,fr}.md restent alignés sur le code', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
    for (const [lang, tpl] of [
      ['en', NARRATIVE_TEMPLATE_EN],
      ['fr', NARRATIVE_TEMPLATE_FR],
    ] as const) {
      const doc = readFileSync(
        path.join(root, 'docs/templates/m1', `narrative.${lang}.md`),
        'utf8',
      );
      for (const phrase of [
        tpl.intro,
        tpl.patient,
        tpl.product,
        tpl.reaction,
        tpl.causality,
        tpl.closing,
      ]) {
        expect(doc, lang).toContain(phrase);
      }
      expect(doc).toContain(NARRATIVE_TEMPLATE_VERSION);
    }
    expect(fill('a {{x}} {{y}}', { x: 1 })).toBe('a 1 ');
  });
});

describe('M1-24 enregistrement, version et audit', () => {
  it('enregistre le brouillon relu : version brouillon mise à jour, audit et icsr.case.updated', async () => {
    const t = narrativeBed();
    const st = await synthCase(t);
    const ctx = t.as('pv_specialist');
    const d = await t.narrative.draft(ctx, st.case.id, 1);
    const r = await t.narrative.save(ctx, st.case.id, 1, {
      narrativeEn: d.narrativeEn,
      narrativeFr: d.narrativeFr,
      senderComments: 'SYNTH Biomed considers the event possibly related.',
      source: 'template_draft',
    });
    expect(r.narrativeEnSha256).toMatch(/^[0-9a-f]{64}$/);
    const after = await t.cases.state(st.case.id);
    expect(after.sections.narrative).toMatchObject({
      narrativeEn: d.narrativeEn,
      narrativeFr: d.narrativeFr,
      senderComments: 'SYNTH Biomed considers the event possibly related.',
    });
    const ev = t.core.audit.all().findLast((e) => e.action === 'update');
    expect(ev?.reason).toBe(`narrative:template_draft:${NARRATIVE_TEMPLATE_VERSION}`);
    expect(t.core.events.published().at(-1)).toMatchObject({
      name: 'icsr.case.updated',
      payload: { caseId: st.case.id, changedSections: ['H'] },
    });
    expect(containsCanary(t.core.audit.all())).toBe(false);
  });

  it('refuse un récit qui contient le nom du déclarant ou des coordonnées (sans écho de la valeur)', async () => {
    const t = narrativeBed();
    const st = await synthCase(t);
    const ctx = t.as('pv_specialist');
    const err = await t.narrative
      .save(ctx, st.case.id, 1, { narrativeEn: `Reported by ${C} Nom, call 514-555-0100.` })
      .catch((e: unknown) => e);
    expect(err).toMatchObject({
      code: 'VALIDATION',
      i18nKey: 'm1.errors.narrative_pii_detected',
    });
    const findings = (err as { details: { findings: string[] } }).details.findings;
    expect(findings.some((f) => f.startsWith('H.1:known_identifier@'))).toBe(true);
    expect(findings.some((f) => f.startsWith('H.1:phone@'))).toBe(true);
    expect(containsCanary(err)).toBe(false);
    await expect(
      t.narrative.save(ctx, st.case.id, 1, {
        narrativeEn: 'SYNTH ok',
        narrativeFr: 'Écrire à synth@exemple.test',
      }),
    ).rejects.toMatchObject({ details: { findings: [expect.stringMatching(/^H\.5\.r:email@/)] } });
    expect((await t.cases.state(st.case.id)).sections.narrative?.narrativeEn).not.toContain(C);
  });

  it('une version verrouillée garde son récit ; l’historique donne les empreintes par version', async () => {
    const t = narrativeBed();
    const st = await synthCase(t);
    await toMedicalReview(t, st.case.id);
    await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
    await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
    await expect(
      t.narrative.save(t.as('pv_specialist'), st.case.id, 1, { narrativeEn: 'SYNTH changed' }),
    ).rejects.toMatchObject({ code: 'LOCKED' });
    const h = await t.narrative.history(t.as('qa'), st.case.id);
    expect(h).toEqual([
      {
        versionNo: 1,
        kind: 'initial',
        locked: true,
        narrativeEnSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
    ]);
    await expect(t.narrative.history(t.as('employee'), st.case.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
