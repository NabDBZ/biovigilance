// Tests d'acceptation M4 — gabarits (lot M4-11). Titres identiques à `gabarits.feature`.
// Données synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  M4_TEMPLATES,
  M4TemplateError,
  renderM4Template,
} from '../../../src/m4-recalls/documents/templates.js';
import { newRecall } from '../../../src/m4-recalls/test-support/fixtures.js';
import {
  SYNTH_FACILITY_LICENCE,
  SYNTH_PRESENTATION,
  SYNTH_SUBSTANCE,
  createM4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const PATIENT = 'Patiente Fictive-Synth';

describe('Fonctionnalité: Gabarits documentaires de M4', () => {
  it('@REQ-M4-070 @REQ-M4-048 Scénario: Aucun PII dans la déclaration de perte ou de vol', async () => {
    const t = createM4TestBed('2027-03-06T15:00:00Z');
    // Étant donné un incident lié à une plainte contenant le nom d'un patient
    const c = await t.complaints.create(t.as('qa'), {
      receivedAt: '2027-03-06T14:00:00Z',
      channel: 'phone',
      reporterType: 'patient',
      reporterName: PATIENT,
      reporterContact: '555-0199',
      productPresentationId: SYNTH_PRESENTATION,
      category: 'tampering_suspected',
      description: `${PATIENT} signale des comprimés manquants (synthétique).`,
      hasAdverseEvent: false,
    });
    const inc = await t.rsd.create(t.as('qp_rsd'), {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      knowledgeAt: '2027-03-06T14:30:00Z',
      description: 'Écart constaté au retour (synthétique).',
      complaintId: c.id,
      lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 5, qtyBase: '50.000000' }],
    });
    // Quand le gabarit "m4.rsd_loss_theft_report" est rendu
    for (const lang of ['fr', 'en'] as const) {
      const doc = await t.documents.lossTheftReport(t.as('qp_rsd'), inc.id as UUID, lang);
      // Alors le document ne contient aucun champ PII
      expect(doc.text).not.toContain('Fictive');
      expect(doc.text).not.toContain('555-0199');
      expect(doc.text).toContain(inc.number);
    }
    // Et une valeur qui ressemble à une coordonnée personnelle est refusée
    expect(() =>
      renderM4Template('m4.rsd_loss_theft_report', 'fr', { circumstances: 'appeler 514-555-0100' }),
    ).toThrow(M4TemplateError);
    expect(() =>
      renderM4Template('m4.rsd_loss_theft_report', 'fr', { circumstances: 'Patient : X' }),
    ).toThrow(M4TemplateError);
  });

  it('@REQ-M4-001 @REQ-M4-006 @REQ-M4-011 Scénario: FRM-0356 prérempli depuis le rappel, en français et en anglais (gabarit Biomed)', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    // Étant donné un rappel décidé sur le lot "L123"
    const { recallId } = await newRecall(t, 'I');
    // Quand le FRM-0356 est rendu en "fr" puis en "en"
    const fr = await t.documents.frm0356(t.as('qa'), recallId, 'fr');
    const en = await t.documents.frm0356(t.as('qa'), recallId, 'en');
    // Alors il contient la classe, les dates, le lot, les quantités et le destinataire
    for (const doc of [fr, en]) {
      expect(doc.text).toContain('L123');
      expect(doc.text).toContain('652');
      expect(doc.text).toContain('2027-03-10T19:05:00.000Z');
      expect(doc.text).toContain('qoc-coq@hc-sc.gc.ca');
    }
    expect(fr.text).toContain('classe : I');
    expect(en.text).toContain('class: I');
    // Chaque gabarit du §10 existe en FR et en EN avec les mêmes champs.
    for (const def of M4_TEMPLATES) {
      for (const f of def.fields) {
        expect(def.body.fr, `${def.key}.${f}`).toContain(`{{${f}}}`);
        expect(def.body.en, `${def.key}.${f}`).toContain(`{{${f}}}`);
      }
    }
    expect(M4_TEMPLATES.length).toBeGreaterThanOrEqual(16);
  });
});
