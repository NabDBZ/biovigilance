import { describe, expect, it } from 'vitest';
import {
  CIOMS_FIELD_IDS,
  CIOMS_TEMPLATES,
  formatDate,
  renderCiomsText,
  toCiomsForm,
} from '../src/cioms/index.js';
import { applyHcProfile } from '../src/regions/hc/index.js';
import { syntheticIcsr } from './support/synthetic.js';
import { richIcsr } from './support/rich.js';

const field = (form: ReturnType<typeof toCiomsForm>, id: string) =>
  form.fields.find((f) => f.id === id)!;

describe('CIOMS I — REQ-M1-022', () => {
  it('gabarits FR et EN complets pour les champs 1 à 25', () => {
    for (const lang of ['fr', 'en'] as const) {
      expect(Object.keys(CIOMS_TEMPLATES[lang]).sort()).toEqual([...CIOMS_FIELD_IDS].sort());
      expect(Object.values(CIOMS_TEMPLATES[lang]).every((l) => l.length > 0)).toBe(true);
    }
    expect(CIOMS_TEMPLATES.fr['14']).not.toBe(CIOMS_TEMPLATES.en['14']);
  });

  it('REQ-M1-022 : champs d’un cas grave canadien (FR)', () => {
    const form = toCiomsForm(richIcsr(), 'fr');
    expect(form.fields.map((f) => f.id)).toEqual([...CIOMS_FIELD_IDS]);
    expect(field(form, '1').value).toBe('SYN');
    expect(field(form, '1a').value).toBe('CA');
    expect(field(form, '2').value).toBe('Masqué');
    expect(field(form, '2a').value).toBe('42 an(s)');
    expect(field(form, '3').value).toBe('F');
    expect(field(form, '4-6').value).toBe('2027-03-01');
    expect(field(form, '7+13').value).toContain('SYNTHETIC hospitalisée pour éruption');
    expect(field(form, '7+13').value).toContain('SYNTH ALT 120 U/L (2027-03-02)');
    const boxes = field(form, '8-12').checkboxes!;
    expect(boxes.find((b) => b.key === 'hospitalisation')?.checked).toBe(true);
    expect(boxes.find((b) => b.key === 'died')?.checked).toBe(true); // D.9 présent
    expect(boxes.find((b) => b.key === 'lifeThreatening')?.checked).toBe(false);
    expect(field(form, '14').value).toContain('Bio-Méthylphénidate ER SYNTH');
    expect(field(form, '15').value).toContain('36 mg once daily (SYNTHETIC)');
    expect(field(form, '16').value).toContain('oral');
    expect(field(form, '17').value).toContain('SYNTH ADHD');
    expect(field(form, '18').value).toBe('2027-01-01 / 2027-03-01');
    expect(field(form, '19').value).toBe('59 jour(s)');
    expect(field(form, '20').value).toBe('Oui'); // retiré, réaction en voie de guérison
    expect(field(form, '21').value).toBe('S.O.'); // G.k.9.i.4 = 4
    expect(field(form, '22').value).toBe('SYNTH concomitant');
    expect(field(form, '23').value).toContain('SYNTHETIC history text');
    expect(field(form, '23').value).toContain('LMP 2027-02-01');
    expect(field(form, '24a').value).toContain('Biomed SYNTH');
    expect(field(form, '24b').value).toBe('CA-BIOMED-2027000001');
    expect(field(form, '24c').value).toBe('2027-03-02');
    expect(field(form, '24d').value).toBe('Étude; Littérature; Professionnel de la santé');
    expect(field(form, '25').value).toBe('2027-03-10');
    expect(field(form, '25a').value).toBe('Initiale');
  });

  it('version anglaise, suivi, consommateur, réintroduction positive', () => {
    const i = syntheticIcsr();
    i.c.latestReceiptDate = '20270401';
    i.c.primarySources[0]!.qualification = '5';
    i.g[0]!.reactionAssessments![0]!.recurrence = '1';
    i.e[0]!.outcome = '3';
    i.d.sex = '1';
    const form = toCiomsForm(i, 'en');
    expect(field(form, '25a').value).toBe('Follow-up');
    expect(field(form, '24d').value).toBe('Consumer or other');
    expect(field(form, '21').value).toBe('Yes');
    expect(field(form, '20').value).toBe('No');
    expect(field(form, '3').value).toBe('M');
    expect(field(form, '8-12').checkboxes?.[0]?.label).toBe('Patient died');
  });

  it('valeurs inconnues, non applicables et masquées', () => {
    const i = syntheticIcsr();
    i.d = { sex: { nullFlavor: 'UNK' }, name: { nullFlavor: 'UNK' } };
    i.e[0]!.startDate = { nullFlavor: 'UNK' };
    i.e[0]!.outcome = '0';
    i.e[0]!.country = undefined;
    i.g[0]!.actionTaken = '4';
    i.g[0]!.reactionAssessments![0]!.recurrence = '2';
    i.g.push({
      id: 'G2',
      role: '1',
      nameAsReported: 'SYNTH-2',
      actionTaken: '1',
      reactionAssessments: [{ reactionId: 'R1', recurrence: '3' }],
      dosages: [{ dose: { value: 5, unit: 'mg' }, startDate: { nullFlavor: 'UNK' } }],
      indications: [{ term: { version: '29.1', code: '19999007' } }],
    });
    i.c.primarySources[0]!.qualification = { nullFlavor: 'UNK' };
    const form = toCiomsForm(i, 'fr');
    expect(field(form, '1').value).toBe('Inconnu');
    expect(field(form, '3').value).toBe('Inconnu');
    expect(field(form, '4-6').value).toBe('');
    expect(field(form, '1a').value).toBe('CA');
    expect(field(form, '20').value).toBe('S.O.; Inconnu');
    expect(field(form, '21').value).toBe('Non; Inconnu');
    expect(field(form, '15').value).toContain('5 mg');
    expect(field(form, '17').value).toBe('MedDRA 19999007');
    expect(field(form, '18').value).toBe('Inconnu / ');
    expect(field(form, '24d').value).toBe('');
    const masked = toCiomsForm(applyHcProfile(richIcsr()).icsr, 'en');
    expect(renderCiomsText(masked)).not.toContain('SYNTH-A');
  });

  it('rendu texte et formatage des dates', () => {
    const text = renderCiomsText(toCiomsForm(syntheticIcsr(), 'fr'));
    expect(text).toContain('14. Médicament(s) suspect(s)');
    expect(text).toContain('[X] Hospitalisation ou prolongation');
    expect(formatDate(undefined)).toBe('');
    expect(formatDate('2027')).toBe('2027');
    expect(formatDate('20270310120000+0000')).toBe('2027-03-10');
  });
});
