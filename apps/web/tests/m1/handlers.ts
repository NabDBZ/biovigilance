// Gestionnaires MSW de l'API de M1 (`/api/v1/m1/**`, réauthentification de M0) pour les tests
// unitaires du client et les tests Playwright (interception `page.route` → `getResponse`).
// Données 100 % synthétiques (préfixe SYNTH), aucune donnée réelle de patient.
import { http, HttpResponse } from 'msw';

const id = (n: number) => `019ad600-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
export const M1_IDS = {
  intake: id(1),
  case: id(2),
  version: id(3),
  message: id(4),
  ack: id(5),
  deadline: id(6),
  challenge: id(7),
  file: id(8),
  user: id(9),
  org: id(10),
  signature: id(11),
};

const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

/** État simulé (modifiable par les tests). */
export interface M1MockState {
  status: string;
  unmaskedWith?: string;
  submittedForms: unknown[];
  patches: unknown[];
  triages: unknown[];
  signatures: unknown[];
  submissions: unknown[];
}

export function createM1MockState(): M1MockState {
  return {
    status: 'medical_review',
    submittedForms: [],
    patches: [],
    triages: [],
    signatures: [],
    submissions: [],
  };
}

const OWNER: Record<string, string> = {
  data_entry: 'pv_specialist',
  coding: 'pv_specialist',
  triage: 'pv_specialist',
  medical_review: 'medical_reviewer',
  approval: 'pv_head',
  submission_pending: 'pv_head',
  submitted: 'pv_specialist',
  acknowledged: 'pv_specialist',
};
const NEXT: Record<string, string> = {
  data_entry: 'complete_data_entry',
  coding: 'code_meddra',
  triage: 'confirm_triage',
  medical_review: 'sign_review',
  approval: 'sign_approval',
  submission_pending: 'generate_and_submit',
  submitted: 'await_ack',
  acknowledged: 'followup_or_close',
};

function deadline() {
  return {
    id: M1_IDS.deadline,
    rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
    // 3 jours, 4 heures et 25 minutes (compte à rebours à la minute).
    dueAt: minutesFromNow(3 * 1440 + 4 * 60 + 25),
    status: 'open',
  };
}

function caseItem(state: M1MockState) {
  return {
    id: M1_IDS.case,
    caseNumber: 'BIO-ICSR-2027-000123',
    safetyReportId: 'CA-BIOMED-SYNTH-000123',
    status: state.status,
    isSerious: true,
    isDomestic: true,
    reportType: 'spontaneous',
    day0At: '2027-03-04T14:00:00.000Z',
    initialReceiptAt: '2027-03-04T14:00:00.000Z',
    occurrenceCountry: 'CA',
    nextAction: NEXT[state.status] ?? 'none',
    ownerRole: OWNER[state.status] ?? 'none',
    updatedAt: '2027-03-04T15:00:00.000Z',
  };
}

function sections(clear: boolean) {
  const pii = (v: string) => (clear ? v : { masked: true });
  return {
    reporters: [
      {
        id: id(20),
        seq: 1,
        qualification: 'physician',
        isPrimaryForRegulatory: true,
        givenName: pii('SYNTH Prénom'),
        familyName: pii('SYNTH Nom'),
        country: 'CA',
      },
    ],
    patient: { id: id(21), sex: 'female', initials: pii('SY'), hasRecordNumber: false },
    products: [{ seq: 1, role: 'suspect', nameAsReported: 'SYNTH Bio-Oxycodone' }],
    reactions: [
      {
        id: id(22),
        seq: 1,
        verbatim: 'SYNTH somnolence importante',
        verbatimLanguage: 'fre',
        meddraVersion: '29.1',
        lltCode: 19990001,
        ptCode: 19990101,
        primarySocCode: 19990901,
        seriousHospital: true,
        seriousnessSource: 'reporter',
        outcome: 'recovering',
        country: 'CA',
      },
    ],
    narrative: { narrativeEn: 'SYNTH narrative: a synthetic patient was hospitalised.' },
    decisions: [{ required: true, ruleCode: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D' }],
  };
}

function message(state: M1MockState) {
  const sent = state.submissions.length > 0;
  return {
    id: M1_IDS.message,
    caseId: M1_IDS.case,
    caseNumber: 'BIO-ICSR-2027-000123',
    versionNo: 1,
    destination: 'HC_CV',
    format: 'R3',
    profile: 'ich-r3@1.11',
    batchNumber: 'BIO-E2B-SYNTH0001',
    messageNumber: 'CA-BIOMED-SYNTH-000123-V1-0001',
    senderId: 'BIOMED-SYNTH',
    receiverId: 'HC-CVP-SIM',
    reportKind: 'initial',
    xsdValid: true,
    ruleResults: [],
    errorCount: 0,
    status: sent ? 'ack_accepted' : 'valid',
    generatedById: M1_IDS.user,
    generatedAt: '2027-03-05T15:00:00.000Z',
    ...(sent ? { sentAt: '2027-03-05T15:05:00.000Z' } : {}),
    acks: sent
      ? [
          {
            id: M1_IDS.ack,
            receivedAt: '2027-03-05T16:00:00.000Z',
            batchCode: 'AA',
            messageCode: 'CA',
            errorCount: 0,
            reconciled: true,
            ackAttachmentId: M1_IDS.file,
          },
        ]
      : [],
  };
}

function challenge(origin: string, locale = 'fr') {
  // Réauthentification simulée : l'IdP renvoie directement vers le retour de M1.
  return {
    challengeId: M1_IDS.challenge,
    targetHash: 'a'.repeat(64),
    meaning: 'reviewed',
    statement: { fr: 'SYNTH énoncé', en: 'SYNTH statement' },
    expiresAt: minutesFromNow(10),
    reauthUrl: `${origin}/${locale}/pv/sign/callback?state=${M1_IDS.challenge}&code=SYNTHCODE`,
  };
}

/** Gestionnaires MSW de M1 (l'origine Web sert de cible au retour de réauthentification). */
export function createM1Handlers(state: M1MockState, webOrigin = 'http://127.0.0.1:3100') {
  return [
    http.post('*/api/v1/m1/intakes/internal-form', async ({ request }) => {
      state.submittedForms.push(await request.json());
      return HttpResponse.json(
        { id: M1_IDS.intake, intakeNumber: 'BIO-INT-2027-000042' },
        { status: 201 },
      );
    }),
    http.get('*/api/v1/m1/intakes', () =>
      HttpResponse.json({
        items: [
          {
            id: M1_IDS.intake,
            intakeNumber: 'BIO-INT-2027-000042',
            channel: 'web_form',
            sourceNature: 'unsolicited',
            status: 'received',
            receivedAt: '2027-03-04T14:00:00.000Z',
            awarenessPartyOrgId: M1_IDS.org,
            summaryFree: { masked: true },
            specialSituations: [],
            dueAt: minutesFromNow(14 * 1440 + 30),
            createdAt: '2027-03-04T14:00:00.000Z',
          },
        ],
      }),
    ),
    http.get('*/api/v1/m1/cases', () =>
      HttpResponse.json({ items: [{ ...caseItem(state), deadline: deadline() }] }),
    ),
    http.get('*/api/v1/m1/cases/:id', ({ request }) => {
      const unmask = new URL(request.url).searchParams.get('unmask');
      if (unmask) state.unmaskedWith = unmask;
      return HttpResponse.json({
        case: caseItem(state),
        version: {
          id: M1_IDS.version,
          caseId: M1_IDS.case,
          versionNo: 1,
          kind: 'initial',
          status: 'draft',
          latestInfoAt: '2027-03-04T14:00:00.000Z',
          significantNewInfo: true,
          day0At: '2027-03-04T14:00:00.000Z',
          changeSummary: 'SYNTH',
          meddraVersion: '29.1',
        },
        sections: sections(Boolean(unmask)),
        deadlines: [deadline()],
        nearestDeadline: deadline(),
        unmasked: Boolean(unmask),
        ...(unmask ? { unmaskReason: unmask } : {}),
      });
    }),
    http.patch('*/api/v1/m1/cases/:id/versions/:v', async ({ request }) => {
      state.patches.push(await request.json());
      return HttpResponse.json({
        caseId: M1_IDS.case,
        versionNo: 1,
        changedSections: ['reactions'],
      });
    }),
    http.post('*/api/v1/m1/cases/:id/versions/:v/triage', async ({ request }) => {
      state.triages.push(await request.json());
      state.status = 'medical_review';
      return HttpResponse.json({ decisions: [] });
    }),
    http.post('*/api/v1/m1/cases/:id/versions/:v/transition', async ({ request }) => {
      const { to } = (await request.json()) as { to: string };
      const from = state.status;
      state.status = to;
      return HttpResponse.json({
        caseId: M1_IDS.case,
        versionNo: 1,
        from,
        to,
        versionStatus: 'draft',
      });
    }),
    http.get('*/api/v1/m1/meddra/search', () =>
      HttpResponse.json([
        {
          version: '29.1',
          lltCode: 19990002,
          lltName: 'SYNTH Somnolence',
          current: true,
          ptCode: 19990101,
          ptName: 'SYNTH Somnolence PT',
          primarySocCode: 19990901,
          primarySocName: 'SYNTH Nervous system',
        },
        {
          version: '29.1',
          lltCode: 19990003,
          lltName: 'SYNTH Drowsy (old)',
          current: false,
          ptCode: 19990101,
          ptName: 'SYNTH Somnolence PT',
          primarySocCode: 19990901,
          primarySocName: 'SYNTH Nervous system',
        },
      ]),
    ),
    http.post('*/api/v1/m1/cases/:id/versions/:v/narrative/draft', () =>
      HttpResponse.json({
        narrativeEn: 'SYNTH drafted narrative.',
        narrativeFr: 'SYNTH récit proposé.',
      }),
    ),
    http.put('*/api/v1/m1/cases/:id/versions/:v/narrative', () => HttpResponse.json({ ok: true })),
    http.get('*/api/v1/m1/cases/:id/versions/:v/causality', () =>
      HttpResponse.json({
        caseId: M1_IDS.case,
        versionNo: 1,
        sourceNature: 'unsolicited',
        implicit: true,
        cells: [
          {
            productSeq: 1,
            reactionSeq: 1,
            assessments: [],
            reasonablePossibility: true,
            missing: false,
          },
        ],
      }),
    ),
    http.put('*/api/v1/m1/cases/:id/versions/:v/causality', () => HttpResponse.json({ cells: [] })),
    http.post('*/api/v1/m1/cases/:id/versions/:v/sign-challenge', () =>
      HttpResponse.json(challenge(webOrigin), { status: 201 }),
    ),
    http.post('*/api/v1/m1/cases/:id/versions/:v/sign', async ({ request }) => {
      state.signatures.push(await request.json());
      state.status = 'approval';
      return HttpResponse.json({
        signatureId: M1_IDS.signature,
        caseId: M1_IDS.case,
        versionNo: 1,
        locked: false,
      });
    }),
    http.post('*/api/v1/m1/cases/:id/versions/:v/messages', () =>
      HttpResponse.json(message(state), { status: 201 }),
    ),
    http.get('*/api/v1/m1/cases/:id/messages', () => HttpResponse.json([message(state)])),
    http.get('*/api/v1/m1/messages', () => HttpResponse.json({ items: [message(state)] })),
    http.post('*/api/v1/m1/messages/:id/sign-challenge', () =>
      HttpResponse.json({ ...challenge(webOrigin), meaning: 'submitted' }, { status: 201 }),
    ),
    http.post('*/api/v1/m1/messages/:id/submit', async ({ request }) => {
      state.submissions.push(await request.json());
      state.status = 'submitted';
      return HttpResponse.json({ submissionId: id(30), signatureId: M1_IDS.signature });
    }),
    http.post('*/api/v1/m0/esign/reauth/complete', () =>
      HttpResponse.json({
        challengeId: M1_IDS.challenge,
        idToken: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJTWU5USCJ9.',
      }),
    ),
  ];
}
