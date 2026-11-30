// Réponses synthétiques de l'API de M4 pour les écrans complets (validées par les contrats).
import {
  m4ConsigneeListSchema,
  m4HhaSchema,
  m4ImportBatchSchema,
  m4ImportErrorSchema,
  m4LossThresholdSchema,
  m4MonthlyReportSchema,
  m4NoSaleWatchSchema,
  m4RsdIncidentSchema,
  m4ShortageSignalSchema,
} from '@biovigil/contracts/m4';

export const uuid = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const SOON = () => new Date(Date.now() + (23 * 60 + 10) * 60_000).toISOString();
const NOW = () => new Date().toISOString();
const q = (v: string) => `${v}.000000`;

export function fixtures() {
  const incident = {
    ...m4RsdIncidentSchema.parse({
      id: uuid(0x5a01),
      number: 'BIO-RSDINC-2027-0002',
      facilityLicenceId: uuid(0x5a02),
      type: 'theft',
      knowledgeAt: NOW(),
      agentDiscoveredAt: null,
      agentPartnerId: null,
      inTransit: false,
      description: 'Vol synthétique.',
      explanation: null,
      thresholdId: null,
      policeService: null,
      policeFileNumber: null,
      policeReportedAt: null,
      hcChannel: null,
      hcReportedAt: null,
      hcReference: null,
      submissionId: null,
      rootCause: null,
      capaRef: null,
      complaintId: null,
      status: 'qualified',
      closedAt: null,
      lines: [{ substanceId: uuid(0x5a03), qtyUnits: 12, qtyBase: q('120') }],
      deadlines: [
        {
          id: uuid(0x5b01),
          rule: 'M4_RSD_THEFT_POLICE_24H',
          ruleVersion: 1,
          entity: { module: 'm4', type: 'rsd_incident', id: uuid(0x5a01) },
          day0: '2027-03-10',
          dueAt: SOON(),
          status: 'open',
          escalationLevel: 0,
        },
      ],
    }),
  };
  const consignees = m4ConsigneeListSchema.parse({
    recallId: uuid(0x5c01),
    frozenDocumentVersionId: null,
    consignees: [
      {
        id: uuid(0x5c02),
        recallId: uuid(0x5c01),
        customerId: uuid(0x5c03),
        level: 'wholesaler',
        shippedByLot: [
          { lotId: uuid(0x5c04), qtyUnits: 200, firstShip: '2027-01-10', lastShip: '2027-01-20' },
        ],
        notifiedAt: NOW(),
        notificationChannel: 'email',
        ackReceivedAt: null,
        response: null,
        qtyReportedOnHand: null,
        qtyReturned: 0,
        followUpCount: 1,
        lastFollowUpAt: NOW(),
      },
    ],
  });
  const signals = {
    items: [
      m4ShortageSignalSchema.parse({
        id: uuid(0x5d01),
        productPresentationId: uuid(0x5d02),
        computedAt: NOW(),
        source: 'forecast',
        weeksOfCover: 7.5,
        projectedStockoutDate: '2027-05-03',
        inputsHash: 'a'.repeat(64),
      }),
    ],
  };
  const noSale = {
    items: [
      m4NoSaleWatchSchema.parse({
        productPresentationId: uuid(0x5e01),
        din: '99000004',
        lastSaleAt: '2026-01-10',
        periodEndAt: '2027-01-10',
        noticeSubmissionId: null,
        resumedSaleAt: null,
        deadline: null,
      }),
    ],
  };
  const zero = q('0');
  const monthly = m4MonthlyReportSchema.parse({
    id: uuid(0x5f01),
    number: 'BIO-RSDRM-2027-02-019ACB00-V1',
    facilityLicenceId: uuid(0x5a02),
    period: '2027-02',
    isFinal: false,
    isNil: false,
    version: 1,
    revisionOfId: null,
    sourceBatchIds: [],
    physicalCountId: null,
    templateVersion: 'ssn-modele-a-confirmer (QO-35)',
    documentVersionId: null,
    deadlineId: null,
    submissionId: null,
    submittedAt: null,
    status: 'reconciling',
    lines: [
      {
        substanceId: uuid(0x5a03),
        productPresentationId: uuid(0x5d02),
        unit: 'units',
        opening: q('100'),
        received: q('50'),
        produced: zero,
        sold: q('30'),
        imported: zero,
        exported: zero,
        destroyed: zero,
        used: zero,
        explainedLosses: zero,
        unexplainedOrTheft: zero,
        closingTheoretical: q('120'),
        physicalCount: q('118'),
        variance: q('-2'),
        varianceIncidentIds: [],
      },
    ],
  });
  const batch = m4ImportBatchSchema.parse({
    id: uuid(0x6001),
    kind: 'stock_movements',
    source: 'manual_upload',
    schemaVersion: 'm4-import/1.0',
    sha256: 'b'.repeat(64),
    periodStart: '2027-01-01T00:00:00.000Z',
    periodEnd: '2027-01-31T00:00:00.000Z',
    periodClosed: false,
    facilityLicenceId: null,
    rowCount: 2,
    errorCount: 0,
    warningCount: 1,
    status: 'validating',
    submittedById: uuid(0x6003),
    acceptedById: null,
    acceptedAt: null,
    supersedesId: null,
    receivedAt: NOW(),
  });
  const errors = [
    m4ImportErrorSchema.parse({
      id: uuid(0x6101),
      rowNumber: 2,
      field: 'written_order_ref',
      code: 'W_MISSING_WRITTEN_ORDER',
      severity: 'warning',
      message: 'vente sans commande écrite',
    }),
  ];
  const thresholds = [
    m4LossThresholdSchema.parse({
      id: uuid(0x6201),
      scope: 'Évaporation des solutions (synthétique)',
      productPresentationId: null,
      maxPercent: 0.5,
      maxUnits: null,
      justificationDocVersionId: uuid(0x6202),
      validFrom: '2027-01-01',
      validTo: null,
      approvedAt: null,
    }),
  ];
  const hha = m4HhaSchema.parse({
    id: uuid(0x6301),
    number: 'BIO-ERS-2027-0007',
    sourceType: 'deviation',
    sourceId: null,
    hazard: 'Danger synthétique',
    exposedPopulation: 'Population synthétique',
    probability: 'medium',
    severity: 'serious',
    proposedClass: 'II',
    medicalNecessity: { sections: [{ code: 'A1', answer: 'Réponse synthétique.' }] },
    shortageRisk: false,
    decision: null,
    decidedAt: null,
    documentVersionId: null,
    recallId: null,
  });
  return { incident, consignees, signals, noSale, monthly, batch, errors, thresholds, hha };
}
