/**
 * Correspondance événement → faits et états de M8 (lot M8-04, §8 : 58 événements consommés).
 *
 * Seules des dimensions **sans PII** sont reprises (codes, statuts, identifiants de produit,
 * de présentation et de substance, booléens) : jamais un utilisateur, un nom, un numéro de
 * dossier ni un texte libre (REQ-M8-001). Un mapping produit des effets :
 * - `fact` : fait quotidien `ev.<événement>` (compte 1, jour civil HE) ;
 * - `state` : mise à jour de l'état courant d'une entité suivie (`m8_entity_state`).
 *
 * @packageDocumentation
 */
import { M8_CONSUMED_EVENTS, type M8EntityKind } from '@biovigil/contracts/m8';

/** Dimensions d'un fait (valeurs scalaires seulement). */
export type FactDims = Record<string, string | number | boolean | null>;

/** Effet « fait ». */
export interface FactEffect {
  type: 'fact';
  /** Instant daté du fait (par défaut : `occurredAt` de l'événement). */
  at?: string | undefined;
  dims: FactDims;
}

/** Effet « état d'entité ». */
export interface StateEffect {
  type: 'state';
  entityKind: M8EntityKind;
  entityId: string;
  /** Nouvel état. */
  state: string;
  /** L'événement ouvre l'entité (`opened_at` = min des instants d'ouverture). */
  opens?: boolean;
  /** L'événement ferme l'entité (la dernière transition décide de `closed_at`). */
  closes?: boolean;
  /** Instant de l'événement métier (par défaut : `occurredAt`). */
  at?: string | undefined;
  presentationId?: string | undefined;
  /** Attributs sans PII : booléens cumulatifs (OU) ou constantes de l'entité. */
  attributes?: Record<string, string | number | boolean | null>;
}

/** Effet d'un événement. */
export type Effect = FactEffect | StateEffect;

/** Correspondance d'un événement. */
export type EventMapping = (payload: Record<string, unknown>, occurredAt: string) => Effect[];

const str = (p: Record<string, unknown>, k: string): string | undefined => {
  const v = p[k];
  return typeof v === 'string' ? v : undefined;
};
const bool = (p: Record<string, unknown>, k: string): boolean | undefined => {
  const v = p[k];
  return typeof v === 'boolean' ? v : undefined;
};
const entityId = (p: Record<string, unknown>, k: string): string => str(p, k) ?? '';
const first = (p: Record<string, unknown>, k: string): string | undefined => {
  const v = p[k];
  return Array.isArray(v) && typeof v[0] === 'string' ? v[0] : undefined;
};
const clean = (d: Record<string, string | number | boolean | null | undefined>): FactDims =>
  Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) as FactDims;

const fact = (
  dims: Record<string, string | number | boolean | null | undefined>,
  at?: string,
): Effect => ({
  type: 'fact',
  dims: clean(dims),
  ...(at ? { at } : {}),
});

const state = (e: Omit<StateEffect, 'type'>): Effect => ({ type: 'state', ...e });

/** Un fait simple, sans dimension. */
const plain: EventMapping = () => [fact({})];

/** Échéance : fait par règle et état (`deadline`). */
const deadline =
  (to: 'open' | 'met' | 'missed' | 'waived' | 'superseded'): EventMapping =>
  (p, at) => {
    const ruleCode = str(p, 'rule');
    const id = (p['deadlineId'] as string | undefined) ?? '';
    const late = typeof p['lateByMinutes'] === 'number' ? p['lateByMinutes'] > 0 : undefined;
    return [
      fact({ ruleCode, status: to, late }),
      state({
        entityKind: 'deadline',
        entityId: id,
        state: to,
        opens: to === 'open',
        closes: to !== 'open',
        at: str(p, 'metAt') ?? str(p, 'dueAt') ?? at,
        attributes: { ruleCode: ruleCode ?? null },
      }),
    ];
  };

/** Table des correspondances (clé : nom de l'événement). */
export const M8_EVENT_MAPPINGS: Readonly<Record<string, EventMapping>> = {
  'core.deadline.scheduled': deadline('open'),
  'core.deadline.met': deadline('met'),
  'core.deadline.missed': deadline('missed'),
  'core.deadline.waived': deadline('waived'),
  'core.deadline.superseded': deadline('superseded'),
  'core.signature.applied': (p) => [fact({ meaning: str(p, 'meaning') })],
  'core.document_version.status_changed': (p) => [
    fact({ documentType: str(p, 'documentType'), module: str(p, 'module'), to: str(p, 'to') }),
  ],
  'core.presentation.din_status_changed': (p) => [
    fact({ presentationId: str(p, 'presentationId'), from: str(p, 'from'), to: str(p, 'to') }),
  ],
  'icsr.case.created': (p) => [
    fact({ presentationId: undefined, productId: first(p, 'productIds') }, str(p, 'day0At')),
  ],
  'icsr.case.triaged': (p) => [
    fact({
      serious: bool(p, 'isSerious'),
      unexpected: bool(p, 'isUnexpected'),
      domestic: bool(p, 'isDomestic'),
    }),
  ],
  'icsr.case.submitted': (p) => [fact({ ruleCode: str(p, 'ruleCode') }, str(p, 'sentAt'))],
  'icsr.case.special_situation_flagged': (p) => [
    fact({
      situations: Array.isArray(p['situations'])
        ? (p['situations'] as string[]).join(',')
        : undefined,
    }),
  ],
  'icsr.case.nullified': (p) => [fact({ reasonCode: str(p, 'reasonCode') })],
  'icsr.message.acknowledged': () => [fact({ negative: false })],
  'icsr.message.rejected': () => [fact({ negative: true })],
  'safety.signal.detected': (p) => [
    fact({ substanceId: str(p, 'substanceId'), sourceType: str(p, 'sourceType') }),
    state({
      entityKind: 'signal',
      entityId: entityId(p, 'signalId'),
      state: 'detected',
      opens: true,
      attributes: { substanceId: str(p, 'substanceId') ?? null, validated: false },
    }),
  ],
  'safety.signal.validated': (p) => [
    fact({ priority: str(p, 'priority') }),
    state({
      entityKind: 'signal',
      entityId: entityId(p, 'signalId'),
      state: 'validated',
      attributes: { validated: true },
    }),
  ],
  'safety.signal.closed': (p) => [
    fact({ conclusion: str(p, 'conclusion') }),
    state({
      entityKind: 'signal',
      entityId: entityId(p, 'signalId'),
      state: 'closed',
      closes: true,
    }),
  ],
  'safety.signal.reopened': (p) => [
    fact({ conclusion: str(p, 'conclusion') }),
    state({
      entityKind: 'signal',
      entityId: entityId(p, 'signalId'),
      state: 'reopened',
      opens: true,
    }),
  ],
  'safety.foreign_action.detected': (p) => [
    fact(
      { substanceId: str(p, 'substanceId'), authority: str(p, 'authorityCode') },
      str(p, 'awarenessAt'),
    ),
  ],
  'safety.foreign_action.notified': (p) => [
    fact({ withinDeadline: bool(p, 'withinDeadline') }, str(p, 'submittedAt')),
  ],
  'safety.risk_communication.disseminated': (p) => [fact({}, str(p, 'disseminatedAt'))],
  'safety.rmp_commitment.completed': (p) => [
    fact({ kind: str(p, 'kind') }),
    state({
      entityKind: 'rmp_commitment',
      entityId: entityId(p, 'commitmentId'),
      state: 'completed',
      opens: true,
      closes: true,
    }),
  ],
  'safety.rmp_commitment.overdue': (p) => [
    fact({ kind: str(p, 'kind') }),
    state({
      entityKind: 'rmp_commitment',
      entityId: entityId(p, 'commitmentId'),
      state: 'overdue',
      opens: true,
      attributes: { overdue: true },
    }),
  ],
  'safety.report.finalized': plain,
  'literature.strategy.approved': (p) => [
    fact({
      substanceId: str(p, 'substanceId'),
      frequencyDays: typeof p['frequencyDays'] === 'number' ? p['frequencyDays'] : undefined,
    }),
    state({
      entityKind: 'literature_strategy',
      entityId: entityId(p, 'strategyId'),
      state: 'approved',
      opens: true,
      attributes: { substanceId: str(p, 'substanceId') ?? null },
    }),
  ],
  'literature.run.completed': (p) => [
    fact({
      strategyId: str(p, 'strategyId'),
      source: str(p, 'sourceCode'),
      newCount: typeof p['newCount'] === 'number' ? p['newCount'] : undefined,
    }),
  ],
  'literature.run.failed': (p) => [
    fact({ strategyId: str(p, 'strategyId'), source: str(p, 'sourceCode') }),
  ],
  'literature.article.screened': (p) => [
    fact({
      substanceId: str(p, 'substanceId'),
      level: str(p, 'level'),
      decision: str(p, 'decision'),
    }),
  ],
  'literature.case.handed_off': plain,
  'supply.complaint.received': (p, at) => [
    fact({ presentationId: str(p, 'productPresentationId') }, str(p, 'receivedAt')),
    state({
      entityKind: 'complaint',
      entityId: entityId(p, 'complaintId'),
      state: 'open',
      opens: true,
      at: str(p, 'receivedAt') ?? at,
      presentationId: str(p, 'productPresentationId'),
    }),
  ],
  'supply.complaint.closed': (p) => [
    fact({}),
    state({
      entityKind: 'complaint',
      entityId: entityId(p, 'complaintId'),
      state: 'closed',
      closes: true,
    }),
  ],
  'supply.recall.decided': (p, at) => [
    fact(
      { recallClass: str(p, 'recallClass'), causesShortage: bool(p, 'causesShortage') },
      str(p, 'decisionAt'),
    ),
    state({
      entityKind: 'recall',
      entityId: entityId(p, 'recallId'),
      state: 'decided',
      opens: true,
      at: str(p, 'decisionAt') ?? at,
      presentationId: first(p, 'productPresentationIds'),
      attributes: { recallClass: str(p, 'recallClass') ?? null },
    }),
  ],
  'supply.recall.closed': (p) => [
    fact({}, str(p, 'at')),
    state({
      entityKind: 'recall',
      entityId: entityId(p, 'recallId'),
      state: 'closed',
      closes: true,
      at: str(p, 'at'),
    }),
  ],
  'supply.shortage.confirmed': (p) => [
    fact({ presentationId: str(p, 'productPresentationId'), rule: str(p, 'rule') }, str(p, 'at')),
    state({
      entityKind: 'shortage',
      entityId: entityId(p, 'shortageId'),
      state: 'confirmed',
      opens: true,
      at: str(p, 'at'),
      presentationId: str(p, 'productPresentationId'),
    }),
  ],
  'supply.shortage.resolved': (p) => [
    fact({ presentationId: str(p, 'productPresentationId') }, str(p, 'at')),
    state({
      entityKind: 'shortage',
      entityId: entityId(p, 'shortageId'),
      state: 'resolved',
      closes: true,
      at: str(p, 'at'),
      presentationId: str(p, 'productPresentationId'),
    }),
  ],
  'supply.discontinuation.decided': (p) => [
    fact({ presentationId: str(p, 'productPresentationId') }, str(p, 'discontinuationDate')),
  ],
  'supply.rsd_incident.detected': (p, at) => [
    fact({ type: str(p, 'type') }, str(p, 'knowledgeAt')),
    state({
      entityKind: 'rsd_incident',
      entityId: entityId(p, 'incidentId'),
      state: 'open',
      opens: true,
      at: str(p, 'knowledgeAt') ?? at,
      attributes: { type: str(p, 'type') ?? null },
    }),
  ],
  'supply.rsd_incident.closed': (p) => [
    fact({ type: str(p, 'type') }),
    state({
      entityKind: 'rsd_incident',
      entityId: entityId(p, 'incidentId'),
      state: 'closed',
      closes: true,
    }),
  ],
  'supply.rsd_monthly_report.submitted': (p) => [
    fact({ period: str(p, 'period'), isNil: bool(p, 'isNil') }),
  ],
  'supply.import.batch_accepted': (p) => [fact({ kind: str(p, 'kind') })],
  'homologation.authorization.status_changed': (p, at) => [
    fact({ from: str(p, 'from'), to: str(p, 'to') }, str(p, 'at')),
    state({
      entityKind: 'authorization',
      entityId: entityId(p, 'authorizationId'),
      state: str(p, 'to') ?? 'unknown',
      opens: true,
      at: str(p, 'at') ?? at,
    }),
  ],
  'homologation.milestone.completed': (p) => [fact({}, str(p, 'actualEndDate'))],
  'homologation.milestone.slipped': (p) => [
    fact({
      planCode: str(p, 'planCode'),
      critical: bool(p, 'critical'),
      varianceDays: typeof p['varianceDays'] === 'number' ? p['varianceDays'] : undefined,
    }),
  ],
  'homologation.standard_clock.exceeded': (p) => [
    fact({
      standardCode: str(p, 'standardCode'),
      daysOver: typeof p['daysOver'] === 'number' ? p['daysOver'] : undefined,
    }),
  ],
  'homologation.report.approved': (p) => [fact({ period: str(p, 'period') })],
  'submission.transmission.sent': (p, at) => [
    fact({ channel: str(p, 'channel'), environment: str(p, 'environment') }, str(p, 'sentAt')),
    state({
      entityKind: 'submission',
      entityId: entityId(p, 'submissionId'),
      state: 'sent',
      opens: true,
      at: str(p, 'sentAt') ?? at,
      attributes: { channel: str(p, 'channel') ?? null },
    }),
  ],
  'submission.receipt.confirmed': (p) => [
    fact({ channel: str(p, 'channel') }, str(p, 'hcOfficialReceiptAt')),
    state({
      entityKind: 'submission',
      entityId: entityId(p, 'submissionId'),
      state: 'receipt_confirmed',
      closes: true,
      at: str(p, 'hcOfficialReceiptAt'),
    }),
  ],
  'submission.ack.received': (p) => [fact({ type: str(p, 'type') }, str(p, 'officialTimestamp'))],
  'submission.hc.validation_rejected': () => [fact({ negative: true })],
  'quality.sop.effective': (p) => [fact({}, str(p, 'effectiveDate'))],
  'quality.deviation.opened': (p, at) => [
    fact({ source: str(p, 'source') }),
    state({
      entityKind: 'deviation',
      entityId: entityId(p, 'deviationId'),
      state: 'open',
      opens: true,
      at,
    }),
  ],
  'quality.capa.closed': (p) => [
    fact({}, str(p, 'occurredAt')),
    state({
      entityKind: 'capa',
      entityId: entityId(p, 'capaId'),
      state: 'closed',
      opens: true,
      closes: true,
      at: str(p, 'occurredAt'),
    }),
  ],
  // Identité de l'apprenant volontairement ignorée (REQ-M8-001) : faits seulement, aucun état
  // par assignation (l'état agrégé vient de `/m7/aggregate/training`).
  'training.assignment.created': plain,
  'training.assignment.completed': plain,
  'training.assignment.overdue': plain,
  'validation.tests.ingested': (p) => [
    fact({
      count: typeof p['count'] === 'number' ? p['count'] : undefined,
      failed: typeof p['failed'] === 'number' ? p['failed'] : undefined,
    }),
  ],
  'validation.traceability.generated': plain,
};

/** Événements consommés sans correspondance (doit rester vide : tests). */
export const M8_UNMAPPED_EVENTS: readonly string[] = M8_CONSUMED_EVENTS.filter(
  (e) => !(e in M8_EVENT_MAPPINGS),
);
