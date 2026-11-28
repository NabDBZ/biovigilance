/** ICSR SYNTHETIC couvrant (presque) tous les éléments du modèle canonique. */
import type { IcsrInput } from '../../src/model/index.js';
import { syntheticIcsr } from './synthetic.js';

export function richIcsr(): IcsrInput {
  const base = syntheticIcsr();
  return {
    ...base,
    c: {
      ...base.c,
      reportType: '2',
      additionalDocumentsAvailable: true,
      documents: [
        {
          description: 'SYNTH discharge summary',
          attachment: { mediaType: 'text/plain', base64: 'U1lOVEg=' },
        },
        { description: 'SYNTH lab report' },
      ],
      otherCaseIdentifiers: true,
      otherIdentifiers: [{ source: 'SYNTH-PARTNER', caseId: 'SYNTH-P-0001' }],
      linkedReports: ['CA-BIOMED-2027000099'],
      nullificationAmendment: '2',
      nullificationReason: 'SYNTHETIC correction of batch number',
      primarySources: [
        {
          title: 'Dr',
          givenName: 'SYNTH-A',
          middleName: 'SYNTH-B',
          familyName: 'SYNTH-C',
          organisation: 'SYNTH Hospital',
          department: 'SYNTH Unit',
          street: '1 SYNTH St',
          city: 'SYNTH-City',
          state: 'QC',
          postcode: 'H0H0H0',
          telephone: '000-000-0000',
          country: 'CA',
          qualification: '2',
          primaryForRegulatory: true,
        },
        {
          familyName: { nullFlavor: 'MSK' },
          qualification: '5',
          country: 'CA',
          primaryForRegulatory: false,
        },
      ],
      sender: {
        type: '1',
        organisation: 'Biomed SYNTH',
        department: 'PV',
        title: 'M.',
        givenName: 'SYNTH',
        familyName: 'SYNTH',
        street: '2 SYNTH St',
        city: 'SYNTH-City',
        state: 'QC',
        postcode: 'H0H0H0',
        country: 'CA',
        telephone: '000',
        fax: '001',
        email: 'pv@example.invalid',
      },
      literature: [
        { reference: 'SYNTH A, SYNTH B. A fictional case. J Synth Med. 2027;1(1):1-2.' },
      ],
      study: {
        registrations: [{ number: 'SYNTH-REG-1', country: 'CA' }],
        name: 'SYNTH Patient Support Program',
        sponsorStudyNumber: 'SYNTH-PSP-001',
        studyType: '3',
      },
    },
    d: {
      name: 'SYN',
      birthDate: { nullFlavor: 'MSK' },
      ageAtOnset: { value: 42, unit: 'a' },
      ageGroup: '5',
      weightKg: 70.5,
      heightCm: 170,
      sex: '2',
      lastMenstrualDate: '20270201',
      medicalHistory: [
        {
          term: { version: '29.1', code: '19999002' },
          startDate: '2019',
          continuing: true,
          comments: 'SYNTHETIC comment',
          familyHistory: false,
        },
        { term: { version: '29.1', code: '19999003' }, endDate: { nullFlavor: 'UNK' } },
      ],
      medicalHistoryText: 'SYNTHETIC history text',
      concomitantTherapies: true,
      pastDrugs: [
        {
          name: 'SYNTH-Past',
          startDate: '2018',
          endDate: '2019',
          indication: { version: '29.1', code: '19999002' },
          reaction: { version: '29.1', code: '19999001' },
        },
      ],
      death: {
        date: '20270305',
        reportedCauses: [{ term: { version: '29.1', code: '19999004' }, text: 'SYNTH cause' }],
        autopsyDone: { nullFlavor: 'UNK' },
        autopsyCauses: [{ text: 'SYNTH autopsy' }],
      },
    },
    e: [
      {
        ...base.e[0]!,
        termHighlighted: '3',
        seriousness: { hospitalisation: true, otherMedicallyImportant: true },
        endDate: { nullFlavor: 'UNK' },
        duration: { value: 3, unit: 'd' },
        medicallyConfirmed: true,
      },
      {
        id: 'R2',
        primarySourceReaction: 'SYNTHETIC nausea',
        term: { version: '29.1', code: '19999005' },
        outcome: '0',
      },
    ],
    f: [
      {
        date: '20270302',
        name: 'SYNTH ALT',
        term: { version: '29.1', code: '19999006' },
        resultCode: '1',
        resultValue: 120,
        resultUnit: 'U/L',
        resultText: 'SYNTH elevated',
        normalLow: '7',
        normalHigh: '56',
        comments: 'SYNTHETIC',
        moreInformationAvailable: false,
      },
      { name: 'SYNTH X-ray', resultText: 'SYNTH normal' },
    ],
    g: [
      {
        ...base.g[0]!,
        substances: [
          {
            name: 'methylphenidate hydrochloride',
            termId: 'SYNTH-SUB',
            strength: { value: 36, unit: 'mg' },
          },
        ],
        countryObtained: 'CA',
        dosages: [
          {
            dose: { value: 36, unit: 'mg' },
            numberOfUnitsInInterval: 1,
            intervalUnit: 'd',
            startDate: '20270101',
            endDate: '20270301',
            duration: { value: 59, unit: 'd' },
            batchNumber: 'SYNTH-LOT-01',
            dosageText: '36 mg once daily (SYNTHETIC)',
            doseFormText: 'extended-release tablet',
            routeText: 'oral',
          },
          { dosageText: 'SYNTH second regimen', routeTermId: 'SYNTH-ROUTE' },
        ],
        cumulativeDose: { value: 2124, unit: 'mg' },
        gestationAtExposure: { value: 8, unit: 'wk' },
        indications: [
          { text: 'SYNTH ADHD', term: { version: '29.1', code: '19999007' } },
          { text: 'SYNTH only text' },
        ],
        actionTaken: '1',
        reactionAssessments: [
          {
            reactionId: 'R1',
            onsetFromStart: { value: 59, unit: 'd' },
            onsetFromLastDose: { value: 2, unit: 'h' },
            recurrence: '4',
            causality: [
              { source: 'Reporter', method: 'Global introspection', result: 'Possible' },
              { source: 'Company', method: 'WHO-UMC', result: 'Probable' },
            ],
          },
          { reactionId: 'R2', causality: [] },
        ],
        additionalInfoCodes: ['2', '9'],
        additionalInfoText: 'SYNTHETIC additional info',
      },
      {
        id: 'G2',
        role: '2',
        nameAsReported: 'SYNTH concomitant',
      },
    ],
    h: {
      narrative: 'SYNTHETIC narrative for a fictional patient.',
      reporterComments: 'SYNTHETIC reporter comment',
      senderDiagnoses: [{ version: '29.1', code: '19999001' }],
      senderComments: 'SYNTHETIC sender comment',
      summaries: [{ text: 'Résumé SYNTHETIC en français.', language: 'fre' }],
    },
  };
}
