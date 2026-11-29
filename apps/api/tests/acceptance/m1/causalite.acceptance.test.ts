// Tests d'acceptation M1 — causalité (lot M1-23). Titres identiques à `causalite.feature`.
// Données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import { CausalityService } from '../../../src/m1-icsr/causality/causality.service.js';
import {
  caseWithSections,
  fullSections,
  signVersion,
  toMedicalReview,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

async function solicitedCase() {
  const t = createM1TestBed();
  const causality = new CausalityService(t.platform, t.cases);
  const st = await caseWithSections(
    t,
    fullSections({ sourceNature: 'solicited', reportType: 'study', study: { programType: 'psp' } }),
    { channel: 'patient_support_program', sourceNature: 'solicited' },
  );
  return { t, causality, caseId: st.case.id };
}

describe('Fonctionnalité: Causalité', () => {
  it('@REQ-M1-008 Scénario: Cas sollicité évalué avant l’approbation', async () => {
    // Étant donné un cas grave venant d'un programme de soutien aux patients, en revue médicale
    const { t, causality, caseId } = await solicitedCase();
    await toMedicalReview(t, caseId);
    // Quand le médecin évaluateur enregistre l'évaluation OMS-UMC "possible" pour chaque couple
    const m = await causality.confirm(t.as('medical_reviewer'), caseId, 1, {
      causalities: [
        { productSeq: 1, reactionSeq: 1, source: 'company', method: 'who_umc', whoUmc: 'possible' },
      ],
    });
    // Alors la possibilité raisonnable de lien causal est retenue
    expect(m.cells).toEqual([
      expect.objectContaining({ reasonablePossibility: true, missing: false }),
    ]);
    // Et la revue médicale signée fait passer le cas à "approval"
    await signVersion(t, t.as('medical_reviewer'), caseId, 1, 'reviewed');
    expect((await t.cases.state(caseId)).case.status).toBe('approval');
  });

  it('@REQ-M1-008 Scénario: Opinion du déclarant respectée', async () => {
    // Étant donné un cas sollicité que Biomed juge "unlikely" selon OMS-UMC
    // Et un déclarant qui considère l'effet lié au produit
    const { t, causality, caseId } = await solicitedCase();
    const ctx = t.as('medical_reviewer');
    // Quand le médecin évaluateur enregistre les deux évaluations
    const m = await causality.confirm(ctx, caseId, 1, {
      causalities: [
        { productSeq: 1, reactionSeq: 1, source: 'company', method: 'who_umc', whoUmc: 'unlikely' },
        {
          productSeq: 1,
          reactionSeq: 1,
          source: 'reporter',
          method: 'reporter_opinion',
          result: 'related',
        },
      ],
    });
    // Alors la possibilité raisonnable de lien causal est retenue pour la déclarabilité
    expect(m.cells[0]?.reasonablePossibility).toBe(true);
    const saved = (await t.cases.state(caseId)).sections.causalities;
    expect(saved.some((c) => c.reasonablePossibility)).toBe(true);
    // Et Biomed ne peut pas enregistrer « non » pour une catégorie qui laisse une possibilité raisonnable
    await expect(
      causality.confirm(ctx, caseId, 1, {
        causalities: [
          {
            productSeq: 1,
            reactionSeq: 1,
            source: 'company',
            method: 'who_umc',
            whoUmc: 'unassessable_unclassifiable',
            reasonablePossibility: false,
          },
        ],
      }),
    ).rejects.toMatchObject({ i18nKey: 'm1.errors.causality_not_prudent' });
  });
});
