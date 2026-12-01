/**
 * Définition des fixtures SYNTHETIC de `fixtures/synthetic/` (spec M1 §14, lot M1-11).
 * Aucun patient, déclarant ni numéro réel ; codes MedDRA FICTIFS (plage 19999xxx) ; DIN fictifs
 * (00000000…). Les fichiers XML et JSON sont régénérés par `UPDATE_FIXTURES=1 pnpm test`.
 */
import type { AckInput, BatchInput, IcsrInput } from '../../src/model/index.js';
import { syntheticIcsr } from './synthetic.js';

export const T0 = '20270310150000+0000';

const LLT = {
  hospitalisationRash: { version: '29.1', code: '19999001' },
  death: { version: '29.1', code: '19999010' },
  overdose: { version: '29.1', code: '19999011' },
  respiratoryDepression: { version: '29.1', code: '19999012' },
  drugIneffective: { version: '29.1', code: '19999013' },
  hepatitis: { version: '29.1', code: '19999014' },
  neonatal: { version: '29.1', code: '19999015' },
} as const;

function batch(id: string, ...icsrs: IcsrInput[]): BatchInput {
  return {
    batchNumber: `SYNTH-BATCH-${id}`,
    senderId: 'SYNTH-BIOMED',
    receiverId: 'SYNTH-HC',
    transmissionTime: T0,
    messages: icsrs.map((icsr, i) => ({
      messageNumber: `SYNTH-MSG-${id}-${i + 1}`,
      senderId: 'SYNTH-BIOMED',
      receiverId: 'SYNTH-HC',
      creationTime: T0,
      icsr,
    })),
  };
}

const base = (n: string, over: (i: IcsrInput) => void): IcsrInput => {
  const i = syntheticIcsr();
  i.c.safetyReportId = `CA-BIOMED-${n}`;
  i.c.worldwideUniqueId = `CA-BIOMED-${n}`;
  i.c.transmissionDate = T0;
  over(i);
  return i;
};

const case01 = () => base('2027000001', () => undefined);

export interface FixtureCase {
  file: string;
  title: string;
  reqs: string[];
  batch: BatchInput;
  maxMessagesPerBatch?: number;
}

export const R3_FIXTURES: FixtureCase[] = [
  {
    file: '01-grave-ca-initial',
    title: 'Cas grave canadien initial : hospitalisation, Bio-Méthylphénidate ER',
    reqs: ['REQ-M1-002', 'REQ-M1-005', 'REQ-M1-006', 'REQ-M1-021', 'REQ-M1-037'],
    batch: batch('01', case01()),
  },
  {
    file: '02-grave-ca-suivi-deces',
    title: 'Suivi du cas 01 : décès du patient (nouveau jour 0)',
    reqs: ['REQ-M1-014', 'REQ-M1-037'],
    batch: batch(
      '02',
      base('2027000001', (i) => {
        i.c.latestReceiptDate = '20270510';
        i.e[0]!.outcome = '5';
        i.e[0]!.seriousness = { hospitalisation: true, death: true };
        i.d.death = {
          date: '20270508',
          reportedCauses: [{ term: LLT.death }],
          autopsyDone: { nullFlavor: 'UNK' },
        };
        i.h.narrative += ' Follow-up: the patient died (SYNTHETIC).';
      }),
    ),
  },
  {
    file: '03-amendement-lot',
    title: 'Amendement sans renseignement nouveau : correction du numéro de lot',
    reqs: ['REQ-M1-015', 'REQ-M1-040'],
    batch: batch(
      '03',
      base('2027000001', (i) => {
        i.c.nullificationAmendment = '2';
        i.c.nullificationReason = 'SYNTHETIC correction of batch number (internal QC)';
        i.g[0]!.dosages![0]!.batchNumber = 'SYNTH-LOT-02';
      }),
    ),
  },
  {
    file: '04-annulation-doublon',
    title: 'Annulation d’un doublon confirmé',
    reqs: ['REQ-M1-016', 'REQ-M1-040'],
    batch: batch(
      '04',
      base('2027000004', (i) => {
        i.c.nullificationAmendment = '1';
        i.c.nullificationReason = 'SYNTHETIC duplicate of CA-BIOMED-2027000001';
        i.c.otherCaseIdentifiers = true;
        i.c.otherIdentifiers = [{ source: 'CA-BIOMED', caseId: 'CA-BIOMED-2027000001' }];
      }),
    ),
  },
  {
    file: '05-etranger-grave-imprevu',
    title: 'Cas étranger (US) grave et imprévu, marque non identifiable',
    reqs: ['REQ-M1-003', 'REQ-M1-011'],
    batch: batch(
      '05',
      base('2027000005', (i) => {
        i.c.safetyReportId = 'US-BIOMED-2027000005';
        i.c.worldwideUniqueId = 'US-BIOMED-2027000005';
        i.c.primarySources[0]!.country = 'US';
        i.e[0]!.country = 'US';
        i.e[0]!.term = LLT.hepatitis;
        i.e[0]!.primarySourceReaction = 'SYNTHETIC acute hepatitis';
        i.e[0]!.primarySourceLanguage = 'eng';
        i.e[0]!.translation = undefined;
        i.g[0] = {
          id: 'G1',
          role: '1',
          nameAsReported: 'methylphenidate (SYNTHETIC, brand not identified)',
          substances: [{ name: 'methylphenidate hydrochloride' }],
          additionalInfoText:
            'Brand could not be identified; presumed Biomed product (REQ-M1-011).',
          reactionAssessments: [
            {
              reactionId: 'R1',
              causality: [
                { source: 'Reporter', method: 'Global introspection', result: 'Possible' },
              ],
            },
          ],
        };
      }),
    ),
  },
  {
    file: '06-litterature',
    title: 'Cas de la littérature (référence Vancouver fictive)',
    reqs: ['REQ-M1-010'],
    batch: batch(
      '06',
      base('2027000006', (i) => {
        i.c.literature = [
          {
            reference:
              'Synth A, Fictif B. A SYNTHETIC case of rash with methylphenidate. J Synth Pharmacovigil. 2027;12(3):45-48.',
          },
        ];
      }),
    ),
  },
  {
    file: '07-parent-enfant',
    title: 'Deux cas liés parent / enfant (C.1.10.r)',
    reqs: ['REQ-M1-026'],
    maxMessagesPerBatch: 2,
    batch: batch(
      '07',
      base('2027000007', (i) => {
        i.c.linkedReports = ['CA-BIOMED-2027000008'];
        i.d.lastMenstrualDate = '20260601';
        i.e[0]!.primarySourceReaction = 'SYNTHETIC maternal rash during pregnancy';
        i.e[0]!.primarySourceLanguage = 'eng';
        i.e[0]!.translation = undefined;
        i.g[0]!.gestationAtExposure = { value: 8, unit: 'wk' };
      }),
      base('2027000008', (i) => {
        i.c.linkedReports = ['CA-BIOMED-2027000007'];
        i.d = {
          name: 'SYC',
          ageGroup: '1',
          sex: '1',
          parent: {
            name: 'SYP',
            age: { value: 31, unit: 'a' },
            sex: '2',
            lastMenstrualDate: '20260601',
          },
        };
        i.e[0] = {
          id: 'R1',
          primarySourceReaction: 'SYNTHETIC neonatal adverse event',
          primarySourceLanguage: 'eng',
          term: LLT.neonatal,
          seriousness: { congenitalAnomaly: true },
          outcome: '3',
          country: 'CA',
        };
        i.g[0]!.reactionAssessments = [
          {
            reactionId: 'R1',
            causality: [{ source: 'Reporter', method: 'Global introspection', result: 'Possible' }],
          },
        ];
      }),
    ),
  },
  {
    file: '08-abus-surdose-opioide',
    title: 'Bio-Oxycodone : surdose et abus (G.k.10.r = 2 et 9)',
    reqs: ['REQ-M1-023', 'REQ-M1-024'],
    batch: batch(
      '08',
      base('2027000009', (i) => {
        i.e[0] = {
          id: 'R1',
          primarySourceReaction: 'SYNTHETIC respiratory depression after overdose',
          primarySourceLanguage: 'eng',
          term: LLT.respiratoryDepression,
          seriousness: { lifeThreatening: true, hospitalisation: true },
          outcome: '1',
          country: 'CA',
        };
        i.g[0] = {
          id: 'G1',
          role: '1',
          nameAsReported: 'Bio-Oxycodone SYNTH',
          substances: [{ name: 'oxycodone hydrochloride' }],
          authorisationNumber: '00000001',
          authorisationCountry: 'CA',
          mahName: 'Biomed SYNTH',
          dosages: [
            { dosageText: 'SYNTHETIC: approx. 10 tablets at once', batchNumber: 'SYNTH-LOT-OXY' },
          ],
          additionalInfoCodes: ['2', '9'],
          actionTaken: '1',
          reactionAssessments: [
            {
              reactionId: 'R1',
              causality: [
                { source: 'Reporter', method: 'Global introspection', result: 'Related' },
              ],
            },
          ],
        };
      }),
    ),
  },
  {
    file: '09-manque-efficacite',
    title: 'Manque d’efficacité inhabituel (drogue nouvelle, Q-05)',
    reqs: ['REQ-M1-025'],
    batch: batch(
      '09',
      base('2027000010', (i) => {
        i.e[0] = {
          id: 'R1',
          primarySourceReaction: 'SYNTHETIC medication did not work',
          primarySourceLanguage: 'eng',
          term: LLT.drugIneffective,
          outcome: '3',
          country: 'CA',
        };
        i.c.fulfilExpeditedCriteria = true;
      }),
    ),
  },
  {
    file: '10-psp-sollicite',
    title: 'Programme de soutien aux patients : cas sollicité (C.5, causalité)',
    reqs: ['REQ-M1-008'],
    batch: batch(
      '10',
      base('2027000011', (i) => {
        i.c.reportType = '2';
        i.c.study = {
          name: 'SYNTH Patient Support Program',
          sponsorStudyNumber: 'SYNTH-PSP-001',
          studyType: '3',
        };
        i.g[0]!.reactionAssessments = [
          {
            reactionId: 'R1',
            causality: [
              {
                source: 'Reporter',
                method: 'Global introspection',
                result: 'Reasonable possibility',
              },
              {
                source: 'Company',
                method: 'Global introspection',
                result: 'Reasonable possibility',
              },
            ],
          },
        ];
      }),
    ),
  },
];

/** 11 : cas reçu d'un partenaire en R2 (import). */
export const R2_PARTNER_FIXTURE: FixtureCase = {
  file: '11-partenaire',
  title: 'Cas reçu du partenaire Concédant-Synth en E2B(R2)',
  reqs: ['REQ-M1-017', 'REQ-M1-019'],
  batch: {
    batchNumber: 'SYNTH-PARTNER-BATCH-11',
    senderId: 'SYNTH-CONCEDANT',
    receiverId: 'SYNTH-BIOMED',
    transmissionTime: '20270302180000+0000',
    messages: [
      {
        messageNumber: 'SYNTH-PARTNER-BATCH-11-1',
        senderId: 'SYNTH-CONCEDANT',
        receiverId: 'SYNTH-BIOMED',
        creationTime: '20270302180000+0000',
        icsr: base('2027000012', (i) => {
          i.c.safetyReportId = 'CA-CONCEDANTSYNTH-P0001';
          i.c.worldwideUniqueId = 'CA-CONCEDANTSYNTH-P0001';
          i.c.sender = { type: '1', organisation: 'Concédant-Synth PV', country: 'IN' };
          i.c.primarySources[0] = { qualification: '3', country: 'CA', primaryForRegulatory: true };
          i.e[0]!.translation = undefined;
          i.e[0]!.primarySourceLanguage = undefined;
          i.h.summaries = [];
        }),
      },
    ],
  },
};

const ackBase = (over: Partial<AckInput>): AckInput => ({
  ackBatchNumber: 'SYNTH-ACK-01',
  senderId: 'SYNTH-HC',
  receiverId: 'SYNTH-BIOMED',
  creationTime: '20270311090000+0000',
  ackedBatchNumber: 'SYNTH-BATCH-01',
  batchCode: 'AA',
  messages: [],
  ...over,
});

export const ACK_FIXTURES: { file: string; title: string; ack: AckInput }[] = [
  {
    file: 'ack-AA-CA',
    title: 'Lot accepté, message chargé',
    ack: ackBase({
      messages: [
        {
          messageNumber: 'SYNTH-MSG-01-1',
          safetyReportId: 'CA-BIOMED-2027000001',
          code: 'CA',
          localReportNumber: 'SYNTH-AER-000001',
          receiptTime: '20270311085900+0000',
        },
      ],
    }),
  },
  {
    file: 'ack-AE-CR',
    title: 'Lot avec erreurs, message rejeté',
    ack: ackBase({
      ackBatchNumber: 'SYNTH-ACK-02',
      batchCode: 'AE',
      messages: [
        {
          messageNumber: 'SYNTH-MSG-01-1',
          safetyReportId: 'CA-BIOMED-2027000001',
          code: 'CR',
          errorText: 'SYNTHETIC: element E.i.7 missing',
        },
      ],
    }),
  },
  {
    file: 'ack-AR',
    title: 'Lot rejeté (toute la transaction est à renvoyer)',
    ack: ackBase({
      ackBatchNumber: 'SYNTH-ACK-03',
      batchCode: 'AR',
      batchComment: 'SYNTHETIC: batch could not be parsed',
    }),
  },
];
