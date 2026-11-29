/**
 * Fabriques de cas synthétiques pour les tests de M1 : intake valide, cas créé, sections complètes,
 * signature électronique (défi + jeton OIDC factice avec MFA). Tous les noms, dates et numéros
 * sont fictifs (préfixe SYNTH).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import type { CaseVersionState } from '../cases/case.service.js';
import type { CriterionInput, CriterionName, StructuredDescriptors } from '../validity/criteria.js';
import type { IntakeSubmitInput } from '../validity/intake.service.js';
import type { TriageInput } from '../triage/triage.service.js';
import type { M1TestBed } from './setup.js';

/** Version MedDRA synthétique active. */
export const SYNTH_MEDDRA = '29.1';
/** Codes synthétiques de la plage 19998xxx (aucun code MedDRA réel : licence P-04 absente). */
export const SYNTH_TERMS = {
  somnolence: {
    meddraVersion: SYNTH_MEDDRA,
    lltCode: 19998006,
    ptCode: 19998006,
    primarySocCode: 19998004,
  },
  hepatitis: {
    meddraVersion: SYNTH_MEDDRA,
    lltCode: 19998002,
    ptCode: 19998002,
    primarySocCode: 19998003,
  },
  drugIneffective: {
    meddraVersion: SYNTH_MEDDRA,
    lltCode: 19998000,
    ptCode: 19998000,
    primarySocCode: 19998001,
  },
  pain: {
    meddraVersion: SYNTH_MEDDRA,
    lltCode: 19998005,
    ptCode: 19998005,
    primarySocCode: 19998001,
  },
} as const;

/** Produit Biomed synthétique (référentiel fictif). */
export const SYNTH_PRODUCT_ID = '019acb00-0000-7000-9000-0000000c5001' as UUID;
export const SYNTH_PRESENTATION_ID = '019acb00-0000-7000-9000-0000000c5002' as UUID;

/** Descripteurs structurés complets. */
export const FULL_DESCRIPTORS: StructuredDescriptors = {
  reporter: { qualification: 'physician', hasName: true },
  patient: { sex: 'female', ageAtOnset: { value: 54, unit: 'year' }, hasInitials: true },
  suspectProduct: {
    nameAsReported: 'SYNTH Bio-Oxycodone',
    productPresentationId: SYNTH_PRESENTATION_ID,
  },
  event: { described: true, lltCode: SYNTH_TERMS.somnolence.lltCode },
};

/** Les 4 critères remplis à `at`. */
export function criteriaAt(at: string): Record<CriterionName, CriterionInput> {
  return {
    reporter: { met: true, metAt: at },
    patient: { met: true, metAt: at },
    suspectProduct: { met: true, metAt: at },
    event: { met: true, metAt: at },
  };
}

/** Crée un intake et le rend valide. */
export async function validIntake(
  t: M1TestBed,
  overrides: Partial<IntakeSubmitInput> = {},
): Promise<UUID> {
  const ctx = t.as('pv_specialist');
  const input: IntakeSubmitInput = {
    channel: 'email',
    receivedAt: '2027-03-04T14:00:00Z',
    summaryFree: 'SYNTHCANARY texte libre du signalement',
    ...overrides,
  };
  const { id } = await t.intakes.submit(ctx, input);
  await t.intakes.checkValidity(ctx, id, {
    criteria: criteriaAt(input.receivedAt),
    descriptors: FULL_DESCRIPTORS,
  });
  return id;
}

/** Sections complètes d'un cas grave canadien (hospitalisation). */
export function fullSections(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    reportType: 'spontaneous',
    occurrenceCountry: 'CA',
    primarySourceCountry: 'CA',
    reporters: [
      {
        seq: 1,
        qualification: 'physician',
        isPrimaryForRegulatory: true,
        givenName: 'SYNTHCANARY Prénom',
        familyName: 'SYNTHCANARY Nom',
        country: 'CA',
      },
    ],
    patient: {
      sex: 'female',
      ageAtOnset: { value: 54, unit: 'year' },
      initials: 'SY-AB',
      birthDate: '1972-05-03',
    },
    products: [
      {
        seq: 1,
        role: 'suspect',
        isBiomedProduct: true,
        productId: SYNTH_PRODUCT_ID,
        productPresentationId: SYNTH_PRESENTATION_ID,
        nameAsReported: 'SYNTH Bio-Oxycodone',
        substances: [{ name: 'oxycodone' }],
        dosages: [{ batchLot: 'SYNTH-LOT-01' }],
        indications: [{ term: SYNTH_TERMS.pain }],
      },
    ],
    reactions: [
      {
        seq: 1,
        verbatim: 'SYNTH somnolence importante',
        verbatimLanguage: 'fre',
        term: SYNTH_TERMS.somnolence,
        seriousHospital: true,
        seriousnessSource: 'reporter',
        country: 'CA',
      },
    ],
    narrative: { narrativeEn: 'SYNTH narrative: a synthetic patient experienced somnolence.' },
    ...over,
  };
}

/** Crée un cas depuis un intake valide et remplit ses sections. */
export async function caseWithSections(
  t: M1TestBed,
  sections: Record<string, unknown> = fullSections(),
  intake: Partial<IntakeSubmitInput> = {},
): Promise<CaseVersionState> {
  const intakeId = await validIntake(t, intake);
  const st = await t.cases.createFromIntake(t.as('pv_specialist'), intakeId, {
    meddraVersion: SYNTH_MEDDRA,
  });
  await t.cases.patchVersion(t.as('pv_specialist'), st.case.id, 1, sections);
  return t.cases.state(st.case.id);
}

/** Enregistre directement une décision de déclarabilité (simule le triage du lot M1-21). */
export async function recordDecision(t: M1TestBed, caseId: UUID, required: boolean): Promise<void> {
  const ctx = t.as('medical_reviewer');
  await t.core.transactions.run(ctx, async (tctx) => {
    const st = await t.cases.state(caseId);
    await t.cases.saveDerived(
      tctx,
      st,
      {
        ...st.sections,
        decisions: [
          {
            id: '019acb00-0000-7000-9000-0000000d0001' as UUID,
            destination: 'HC_CV',
            required,
            ...(required ? { ruleCode: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D' } : {}),
            ruleSetVersion: 'synthetic',
            rationale: 'SYNTH',
            decidedById: ctx.actor.id,
            decidedAt: t.clock.now().toISOString(),
          },
        ],
      },
      {},
    );
  });
}

/** Signe une version (défi, jeton OIDC frais avec MFA, signature). */
export async function signVersion(
  t: M1TestBed,
  ctx: RequestContext,
  caseId: UUID,
  versionNo: number,
  meaning: 'reviewed' | 'approved',
  reason?: string,
) {
  const challenge = await t.cases.signChallenge(ctx, caseId, versionNo, meaning);
  const nonce = t.biz.esign.nonceOf(challenge.challengeId);
  const idToken = t.biz.oidc.issueIdToken({ sub: ctx.actor.id, nonce: nonce ?? '' });
  return t.cases.sign(ctx, caseId, versionNo, {
    meaning,
    esign: { challengeId: challenge.challengeId, idToken },
    ...(reason ? { reason } : {}),
  });
}

/** Mène un cas jusqu'à la revue médicale (codage et triage simulés). */
export async function toMedicalReview(t: M1TestBed, caseId: UUID, required = true): Promise<void> {
  await t.cases.transition(t.as('pv_specialist'), caseId, 1, 'coding');
  await t.cases.transition(t.as('pv_specialist'), caseId, 1, 'triage');
  await recordDecision(t, caseId, required);
  await t.cases.transition(t.as('medical_reviewer'), caseId, 1, 'medical_review');
}

/**
 * Confirme le triage d'une version en reprenant la gravité saisie et les propositions de la RSI
 * (le cas doit être à l'état `triage`).
 */
export async function confirmTriage(
  t: M1TestBed,
  caseId: UUID,
  over: Partial<TriageInput> = {},
  versionNo?: number,
) {
  const st = await t.cases.state(caseId, versionNo);
  const proposals = await t.rsi.propose(st.sections, t.clock.now().toISOString());
  const input: TriageInput = {
    reactionSeriousness: st.sections.reactions.map((r) => ({
      reactionSeq: r.seq,
      seriousDeath: r.seriousDeath,
      seriousLifeThreat: r.seriousLifeThreat,
      seriousHospital: r.seriousHospital,
      seriousDisability: r.seriousDisability,
      seriousCongenital: r.seriousCongenital,
      seriousOtherMedical: r.seriousOtherMedical,
      seriousnessSource: r.seriousnessSource,
    })),
    expectedness: proposals
      .filter((p) => p.rsiId)
      .map((p) => ({
        productSeq: p.productSeq,
        reactionSeq: p.reactionSeq,
        rsiId: p.rsiId as UUID,
        systemProposal: p.systemProposal,
        expected: p.systemProposal,
      })),
    ...(st.case.occurrenceCountry ? { occurrenceCountry: st.case.occurrenceCountry } : {}),
    isDomestic: st.case.occurrenceCountry ? st.case.occurrenceCountry === 'CA' : true,
    sourceNature: st.case.sourceNature,
    specialSituations: st.sections.flags.map((f) => f.situation),
    ...over,
  };
  return t.triage.confirm(t.as('medical_reviewer'), caseId, st.version.versionNo, input);
}

/** Mène un cas jusqu'au triage (saisie et codage). */
export async function toTriage(t: M1TestBed, caseId: UUID, versionNo = 1): Promise<void> {
  await t.cases.transition(t.as('pv_specialist'), caseId, versionNo, 'coding');
  await t.cases.transition(t.as('pv_specialist'), caseId, versionNo, 'triage');
}

/** Monographie synthétique (version de document fictive). */
export const SYNTH_MONOGRAPH_VERSION = '019acb00-0000-7000-9000-0000000e0001' as UUID;

/** Crée et active une RSI (signature `approved` par pv_head). */
export async function activeRsi(
  t: M1TestBed,
  input: {
    productId?: UUID;
    effectiveFrom?: string;
    terms: { ptCode: number; fatalListed?: boolean; qualifier?: string }[];
  },
) {
  const ctx = t.as('pv_head');
  const draft = await t.rsi.create(ctx, {
    productId: input.productId ?? SYNTH_PRODUCT_ID,
    documentVersionId: SYNTH_MONOGRAPH_VERSION,
    effectiveFrom: input.effectiveFrom ?? '2026-01-01T05:00:00Z',
    meddraVersion: SYNTH_MEDDRA,
    terms: input.terms,
  });
  const challenge = await t.rsi.activationChallenge(ctx, draft.id);
  const idToken = t.biz.oidc.issueIdToken({
    sub: ctx.actor.id,
    nonce: t.biz.esign.nonceOf(challenge.challengeId) ?? '',
  });
  return t.rsi.activate(ctx, draft.id, { challengeId: challenge.challengeId, idToken });
}
