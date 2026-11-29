/**
 * Jeux synthétiques et scénarios réutilisables de M4 (ERS, décision de rappel). Aucune donnée
 * réelle.
 *
 * @packageDocumentation
 */
import { submissionTransmissionSent, type UUID } from '@biovigil/contracts';
import { newId } from '../common/platform.js';
import { ANNEX_A_SECTIONS } from '../hha/hha.service.js';
import type { CustomerRow, StockMovementRow } from '../store/model.js';
import { SYNTH_PRESENTATION, type M4TestBed } from './setup.js';

/** Lot de fabrication synthétique (« L123 »). */
export const SYNTH_LOT = '019acb00-0000-7000-9000-000000410001' as UUID;
/** Lot d'import synthétique. */
export const SYNTH_BATCH = '019acb00-0000-7000-9000-000000420001' as UUID;

/** Client synthétique. */
export function customer(t: M4TestBed, n: number, type: string): CustomerRow {
  return {
    id: newId(t.clock),
    externalId: `SYNTH-C${n}`,
    type,
    legalName: `Client fictif ${n}`,
    address: '0, voie fictive (synthétique)',
    province: 'QC',
    rsdLicenceNumber: null,
    professionalLicenceNo: null,
    contactName: null,
    contactEmail: null,
    recallContactEmail: `rappels-${n}@exemple.test`,
    ramqWholesaler: type === 'wholesaler',
    lastVerifiedAt: null,
    active: true,
    deletedAt: null,
    deletedReason: null,
  };
}

/** Mouvement synthétique. */
function movement(
  t: M4TestBed,
  over: Partial<StockMovementRow> & Pick<StockMovementRow, 'type' | 'qtyUnits'>,
): StockMovementRow {
  return {
    id: newId(t.clock),
    batchId: SYNTH_BATCH,
    erpMovementId: `ERP-${Math.random().toString(36).slice(2, 10)}`,
    occurredAt: '2027-02-01T15:00:00.000Z',
    facilityLicenceId: null,
    lotId: SYNTH_LOT,
    location: 'available',
    qtyBase: null,
    customerId: null,
    isSample: false,
    documentRef: null,
    writtenOrderRef: null,
    writtenOrderDate: null,
    correctionOfId: null,
    ...over,
  };
}

/**
 * Ventes importées du lot « L123 » : 3 grossistes et 2 hôpitaux, dont 1 échantillon (§13), plus
 * une réception de 1 000 unités. Rend les clients.
 */
export async function seedSales(t: M4TestBed): Promise<CustomerRow[]> {
  const customers = [
    customer(t, 1, 'wholesaler'),
    customer(t, 2, 'wholesaler'),
    customer(t, 3, 'wholesaler'),
    customer(t, 4, 'hospital'),
    customer(t, 5, 'hospital'),
  ];
  await t.core.transactions.run(t.as('qa'), async (tctx) => {
    await t.store.insert(tctx, 'm4Lot', {
      id: SYNTH_LOT,
      productPresentationId: SYNTH_PRESENTATION,
      lotNumber: 'L123',
      manufacturedAt: '2026-10-01',
      expiresAt: '2028-09-30',
      licensorPartnerId: null,
      qtyManufacturedOrImported: 1000,
    });
    for (const c of customers) await t.store.insert(tctx, 'm4Customer', c);
    await t.store.insert(
      tctx,
      'm4StockMovement',
      movement(t, { type: 'receipt', qtyUnits: 1000, occurredAt: '2027-01-05T15:00:00.000Z' }),
    );
    const sales: [number, number, string, boolean][] = [
      [0, -200, '2027-01-10', false],
      [0, -100, '2027-02-10', false],
      [1, -150, '2027-01-12', false],
      [2, -120, '2027-01-15', false],
      [3, -80, '2027-01-20', false],
      [4, -2, '2027-01-22', true],
    ];
    for (const [i, qty, day, sample] of sales) {
      await t.store.insert(
        tctx,
        'm4StockMovement',
        movement(t, {
          type: sample ? 'sample' : 'sale',
          qtyUnits: qty,
          customerId: (customers[i] as CustomerRow).id,
          isSample: sample,
          occurredAt: `${day}T15:00:00.000Z`,
        }),
      );
    }
    await t.store.insert(
      tctx,
      'm4StockMovement',
      movement(t, { type: 'export', qtyUnits: -50, occurredAt: '2027-01-25T15:00:00.000Z' }),
    );
  });
  return customers;
}

/** Simule l'envoi consigné par M6 (`submission.transmission.sent`, mode paquet) et le livre. */
export async function sentByM6(t: M4TestBed, submissionId: UUID, sentAt: string): Promise<void> {
  // La preuve ne peut pas être future : l'horloge avance jusqu'à l'envoi si besoin.
  if (t.clock.now().getTime() < Date.parse(sentAt))
    t.clock.set(new Date(Date.parse(sentAt) + 60_000));
  const m6 = t.core.events.forModule('m6');
  await t.core.transactions.run(t.as('regulatory_affairs'), (tctx) =>
    m6.publish(tctx, submissionTransmissionSent, {
      transmissionId: newId(t.clock),
      submissionId,
      channel: 'email',
      mode: 'package',
      environment: 'production',
      attempt: 1,
      sentAt,
    }),
  );
  await t.core.events.drain();
}

/** Rappel décidé (ventes importées, ERS complète, décision signée à l'heure de l'horloge). */
export async function newRecall(t: M4TestBed, recallClass: 'I' | 'II' | 'III') {
  const customers = await seedSales(t);
  const h = await createHha(t);
  const out = await decide(t, h.id as UUID, recallDecision(recallClass));
  return { recallId: out.recallId as UUID, customers };
}

/** Prépare un rapport à SC (demande à M6) puis, si `sentAt`, simule son envoi consigné. */
export async function report(
  t: M4TestBed,
  recallId: UUID,
  type: string,
  documentVersionId: UUID,
  sentAt?: string,
) {
  const out = await t.recalls.createHcReport(t.as('qa'), recallId, { type, documentVersionId });
  if (sentAt) await sentByM6(t, out.submissionId, sentAt);
  return out;
}

/** Enregistre les lettres de rappel FR et EN. */
export async function letters(t: M4TestBed, recallId: UUID) {
  for (const [language, documentVersionId] of [
    ['fr', DOC.letterFr],
    ['en', DOC.letterEn],
  ] as const) {
    await t.recalls.addCommunication(t.as('qa'), recallId, {
      audience: 'consignees',
      language,
      documentVersionId,
    });
  }
}

/** Mène un rappel décidé jusqu'à `ready_to_launch` (FRM-0356, stratégie, copie des communications). */
export async function toReadyToLaunch(t: M4TestBed, recallId: UUID, sentAt: string) {
  await report(t, recallId, 'initial_24h', DOC.frm0356, sentAt);
  await report(t, recallId, 'strategy_72h', DOC.strategy, sentAt);
  await letters(t, recallId);
  await report(t, recallId, 'comms_prelaunch', DOC.commsCover, sentAt);
}

/** Génère (ventes et échantillons) puis gèle la liste des destinataires. */
export async function freezeConsignees(t: M4TestBed, recallId: UUID) {
  const qa = t.as('qa');
  await t.consignees.generate(qa, recallId, {
    lotIds: [SYNTH_LOT],
    includeSamples: true,
    includeInTransit: false,
  });
  const challenge = await t.consignees.freezeChallenge(qa, recallId);
  return t.consignees.freeze(qa, recallId, { esign: t.proof(qa, challenge) });
}

/** Lance le rappel (avis téléphonique consigné pour un type I, signature `approved`). */
export async function launch(t: M4TestBed, recallId: UUID) {
  const qa = t.as('qa');
  await t.recalls.recordPhoneNotice(qa, recallId, t.clock.now().toISOString());
  const challenge = await t.recalls.actionChallenge(qa, recallId, 'launch');
  return t.recalls.launch(qa, recallId, { esign: t.proof(qa, challenge) });
}

/** Versions de documents synthétiques (identifiants fictifs ; vérifiées par M6 en intégration). */
export const DOC = {
  frm0356: '019acb00-0000-7000-9000-000000430001' as UUID,
  strategy: '019acb00-0000-7000-9000-000000430002' as UUID,
  letterFr: '019acb00-0000-7000-9000-000000430003' as UUID,
  letterEn: '019acb00-0000-7000-9000-000000430004' as UUID,
  commsCover: '019acb00-0000-7000-9000-000000430005' as UUID,
  final: '019acb00-0000-7000-9000-000000430006' as UUID,
};

/** Nécessité médicale complète (11 rubriques de l'annexe A, texte synthétique). */
export const FULL_ANNEX_A = {
  sections: ANNEX_A_SECTIONS.map((code) => ({ code, answer: `Réponse synthétique ${code}.` })),
};

/** Crée une ERS synthétique. */
export function createHha(
  t: M4TestBed,
  over: { probability?: string; severity?: string; sections?: number } = {},
) {
  return t.hha.create(t.as('qa'), {
    sourceType: 'licensor_notice',
    hazard: 'Contamination particulaire (synthétique).',
    exposedPopulation: 'Patients adultes (synthétique).',
    probability: over.probability ?? 'medium',
    severity: over.severity ?? 'serious',
    medicalNecessity: over.sections
      ? { sections: FULL_ANNEX_A.sections.slice(0, over.sections) }
      : FULL_ANNEX_A,
    shortageRisk: false,
  });
}

/** Corps d'une décision de rappel (sans la preuve de signature). */
export function recallDecision(
  recallClass: 'I' | 'II' | 'III',
  over: Record<string, unknown> = {},
) {
  return {
    decision: 'recall' as const,
    proposedClass: recallClass,
    recall: {
      lotIds: [SYNTH_LOT],
      levels: ['wholesaler', 'retail_pharmacy', 'hospital'],
      reason: 'Contamination particulaire (synthétique).',
      problemIdentifiedAt: '2027-03-09T15:00:00Z',
      plannedStartAt: '2027-03-14T13:00:00Z',
      plannedEndAt: '2027-04-30T21:00:00Z',
      causesShortage: false,
      orderedByMinister: false,
      ...over,
    },
  };
}

/** Signe la décision d'une ERS (défi → preuve → décision) ; l'horloge fixe le jour 0. */
export async function decide(t: M4TestBed, hhaId: UUID, body: Record<string, unknown>) {
  const qa = t.as('qa');
  const challenge = await t.hha.decisionChallenge(qa, hhaId, body);
  return t.hha.decide(qa, hhaId, { ...body, esign: t.proof(qa, challenge) });
}
