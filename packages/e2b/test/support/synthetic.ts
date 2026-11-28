/**
 * Cas SYNTHETIC pour les tests : aucun nom, initiales, date de naissance ni numéro réels.
 * Toutes les valeurs identifiantes portent le préfixe SYNTH.
 */
import type { BatchInput, IcsrInput } from '../../src/model/index.js';

export function syntheticIcsr(overrides: Partial<IcsrInput> = {}): IcsrInput {
  return {
    c: {
      safetyReportId: 'CA-BIOMED-2027000001',
      transmissionDate: '20270310120000+0000',
      reportType: '1',
      initialReceiptDate: '20270302',
      latestReceiptDate: '20270302',
      additionalDocumentsAvailable: false,
      fulfilExpeditedCriteria: true,
      worldwideUniqueId: 'CA-BIOMED-2027000001',
      firstSender: '2',
      primarySources: [
        {
          givenName: 'SYNTH-Prenom',
          familyName: 'SYNTH-Nom',
          organisation: 'SYNTH Clinique',
          city: 'SYNTH-Ville',
          country: 'CA',
          qualification: '1',
          primaryForRegulatory: true,
        },
      ],
      sender: {
        type: '1',
        organisation: 'Biomed SYNTH PV',
        department: 'Pharmacovigilance',
        city: 'SYNTH-Ville',
        country: 'CA',
        email: 'pv@example.invalid',
      },
    },
    d: {
      name: 'SYN',
      ageAtOnset: { value: 42, unit: 'a' },
      sex: '2',
      weightKg: 70,
    },
    e: [
      {
        id: 'R1',
        primarySourceReaction: 'SYNTHETIC hospitalisée pour éruption',
        primarySourceLanguage: 'fre',
        translation: 'SYNTHETIC hospitalised for rash',
        term: { version: '29.1', code: '10037844' },
        seriousness: { hospitalisation: true },
        startDate: '20270301',
        outcome: '2',
        country: 'CA',
      },
    ],
    g: [
      {
        id: 'G1',
        role: '1',
        nameAsReported: 'Bio-Méthylphénidate ER SYNTH',
        substances: [{ name: 'methylphenidate hydrochloride' }],
        authorisationNumber: '00000000',
        authorisationCountry: 'CA',
        mahName: 'Biomed SYNTH',
        dosages: [
          { dose: { value: 36, unit: 'mg' }, batchNumber: 'SYNTH-LOT-01', routeText: 'oral' },
        ],
        actionTaken: '1',
        reactionAssessments: [
          {
            reactionId: 'R1',
            causality: [{ source: 'Reporter', method: 'Global introspection', result: 'Possible' }],
          },
        ],
      },
    ],
    h: {
      narrative: 'SYNTHETIC case. A patient in their forties was hospitalised for a rash.',
      summaries: [{ text: 'Cas SYNTHETIC. Hospitalisation pour éruption.', language: 'fre' }],
    },
    ...overrides,
  };
}

export function syntheticBatch(icsr: IcsrInput = syntheticIcsr()): BatchInput {
  return {
    batchNumber: 'SYNTH-BATCH-0001',
    senderId: 'SYNTH-SENDER',
    receiverId: 'SYNTH-RECEIVER',
    transmissionTime: '20270310120000+0000',
    messages: [
      {
        messageNumber: 'SYNTH-MSG-0001',
        senderId: 'SYNTH-SENDER',
        receiverId: 'SYNTH-RECEIVER',
        creationTime: '20270310120000+0000',
        icsr,
      },
    ],
  };
}
