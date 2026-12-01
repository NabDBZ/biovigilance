// Tests d'acceptation M1 (spec §13) — validité, jour 0 et service des cas versionné.
// Chaque titre reprend le scénario Gherkin de `cas-et-validite.feature` et ses étiquettes REQ.
// Données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import { dump } from '../../../src/m1-icsr/test-support/canary.js';
import {
  FULL_DESCRIPTORS,
  caseWithSections,
  criteriaAt,
  fullSections,
  signVersion,
  toMedicalReview,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

async function rejection(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return dump(e);
  }
  throw new Error('aurait dû être refusé');
}

describe('Fonctionnalité: Jour 0 et échéance des cas graves canadiens', () => {
  it('@REQ-M1-006 Scénario: Intake sans patient identifiable', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    // Étant donné un courriel qui décrit "des patients" sans aucun descripteur
    const { id } = await t.intakes.submit(ctx, {
      channel: 'email',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH plusieurs patients ont eu des nausées',
    });
    // Quand le spécialiste vérifie la validité
    const r = await t.intakes.checkValidity(ctx, id, {
      criteria: { ...criteriaAt('2027-03-04T14:00:00Z'), patient: { met: false } },
      descriptors: { ...FULL_DESCRIPTORS, patient: {}, patientCount: 3 },
    });
    // Alors l'intake passe à "incomplete"
    expect(r.status).toBe('incomplete');
    // Et aucune échéance de 15 jours n'est créée
    expect(
      await t.platform.deadlines.listForEntity({ module: 'm1', type: 'icsr_intake', id }),
    ).toEqual([]);
    // Et une tâche de suivi est créée
    expect(r.taskId).toBeDefined();
  });

  it('@REQ-M1-006 Scénario: Descripteur présent seulement dans le récit', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    // Étant donné un intake dont l'âge du patient figure uniquement dans le texte libre
    const { id } = await t.intakes.submit(ctx, {
      channel: 'phone',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH patiente de 54 ans, somnolence',
    });
    // Quand le spécialiste tente de marquer le critère "patient" comme rempli
    const msg = await rejection(
      t.intakes.checkValidity(ctx, id, {
        criteria: criteriaAt('2027-03-04T14:00:00Z'),
        descriptors: { ...FULL_DESCRIPTORS, patient: {} },
      }),
    );
    // Alors le système exige un champ structuré (âge, sexe, initiales ou numéro)
    expect(msg).toContain('structured_field_required');
    expect((await t.repo.getIntake(id))?.status).toBe('received');
  });
});

describe('Fonctionnalité: Triage et déclarabilité (contrôles du service des cas)', () => {
  it('@REQ-M1-007 Scénario: Interdiction de déclasser la gravité du déclarant', async () => {
    const t = createM1TestBed();
    // Étant donné une réaction que le déclarant a qualifiée de grave (hospitalisation)
    const st = await caseWithSections(t);
    // Quand le médecin évaluateur tente de décocher le critère de gravité
    const reaction = (fullSections().reactions as Record<string, unknown>[])[0]!;
    const msg = await rejection(
      t.cases.patchVersion(t.as('medical_reviewer'), st.case.id, 1, {
        reactions: [{ ...reaction, seriousHospital: false }],
      }),
    );
    // Alors le système refuse
    expect(msg).toContain('reporter_seriousness_downgrade');
    // Et invite à documenter l'opinion de Biomed dans H.4
    expect(msg).toContain('H.4');
  });

  it('@REQ-M1-008 Scénario: Cas sollicité d’un programme de soutien aux patients sans causalité', async () => {
    const t = createM1TestBed();
    // Étant donné un cas grave venant d'un programme de soutien aux patients
    const st = await caseWithSections(
      t,
      fullSections({
        sourceNature: 'solicited',
        reportType: 'study',
        study: { programType: 'psp' },
      }),
      { channel: 'patient_support_program', sourceNature: 'solicited' },
    );
    await toMedicalReview(t, st.case.id);
    // Quand l'approbation est demandée sans évaluation de causalité
    const msg = await rejection(
      signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed'),
    );
    // Alors la transition vers "approval" est refusée
    expect(msg).toContain('causality_required_for_solicited');
    expect((await t.cases.state(st.case.id)).case.status).toBe('medical_review');
  });
});

describe('Fonctionnalité: Suivis, amendements et immuabilité', () => {
  async function submittedAndAcknowledged() {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toMedicalReview(t, st.case.id);
    await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
    await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
    const system = t.core.context({ actor: { kind: 'system', roles: [] } });
    await t.cases.systemTransition(system, st.case.id, 'submitted', 'M6');
    await t.cases.systemTransition(system, st.case.id, 'acknowledged', 'ACK AA/CA');
    return { t, caseId: st.case.id };
  }

  it('@REQ-M1-014 Scénario: Suivi important qui relance l’horloge (version followup, nouveau jour 0)', async () => {
    // Étant donné un cas déjà soumis et accusé "AA/CA"
    const { t, caseId } = await submittedAndAcknowledged();
    // Quand un suivi indiquant le décès du patient est reçu le "2027-05-10"
    const v2 = await t.cases.createVersion(t.as('pv_specialist'), caseId, {
      kind: 'followup',
      significantNewInfo: true,
      latestInfoAt: '2027-05-10T14:00:00Z',
      changeSummary: 'SYNTH décès du patient',
    });
    // Alors une version "followup" est créée avec le jour 0 "2027-05-10"
    expect(v2.version.kind).toBe('followup');
    expect(v2.version.day0At?.slice(0, 10)).toBe('2027-05-10');
  });

  it('@REQ-M1-015 Scénario: Correction sans information nouvelle', async () => {
    // Étant donné un cas soumis contenant une faute de frappe dans le lot
    const { t, caseId } = await submittedAndAcknowledged();
    // Quand le spécialiste crée une version "amendment"
    const v2 = await t.cases.createVersion(t.as('pv_specialist'), caseId, {
      kind: 'amendment',
      significantNewInfo: false,
      latestInfoAt: '2027-03-04T15:00:00Z',
      changeSummary: 'SYNTH correction du numéro de lot',
    });
    // Alors la version n'a pas de jour 0
    expect(v2.version.day0At).toBeUndefined();
  });

  it('@REQ-M1-031 @REQ-M1-032 Scénario: Immuabilité d’une version verrouillée', async () => {
    // Étant donné une version approuvée et verrouillée
    const { t, caseId } = await submittedAndAcknowledged();
    const locked = await t.cases.state(caseId, 1);
    expect(locked.version.lockedAt).toBeDefined();
    // Quand une modification directe de la réaction est tentée
    const msg = await rejection(
      t.core.transactions.run(t.as('pv_specialist'), (tctx) =>
        t.repo.saveSections(tctx, locked.version.id, { ...locked.sections, reactions: [] }),
      ),
    );
    // Alors la (base) refuse la modification — en base : déclencheur icsr_version_child_guard
    // (test PostgreSQL `crypto/clinical.db.test.ts`)
    expect(msg).toContain('version_locked');
    // Et la tentative est journalisée : la version reste intacte, l'historique d'audit est vérifiable
    expect((await t.cases.state(caseId, 1)).sections.reactions).toHaveLength(1);
    expect((await t.core.audit.verifyChain()).ok).toBe(true);
  });
});
