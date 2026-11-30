/**
 * Endpoints de M4 servis hors du catalogue `M4_ROUTES` (63 routes, M4 §7), ajoutés par
 * l'implémentation (lots M4-05 à M4-20) et acceptés par la décision
 * `2026-11-29-m4-routes-ajoutees` : lectures, défis de signature (instantané calculé côté
 * serveur), actions complémentaires et accusé public d'un destinataire de rappel. L'API les sert
 * dans son OpenAPI avec `M4_ROUTES` (modèle : `M0_ADDED_ROUTES`).
 *
 * Erreurs : les refus métier de la spec (« 422 ») sont rendus en `VALIDATION` (400) avec
 * `details.reason` (`M4_ERROR_REASONS`) ; aucun code 422 au socle (décision du 2026-11-29).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { deadlineViewSchema } from '../../deadlines.js';
import { signatureChallengeSchema } from '../../esign.js';
import type { ApiResponseDef, ApiRouteDef, HttpMethod } from '../../api/route.js';
import * as s from './schemas.js';

const BASE = '/api/v1/m4';

interface AddedSpec {
  op: string;
  summary: string;
  access: string;
  params?: z.AnyZodObject;
  query?: z.AnyZodObject;
  body?: z.ZodTypeAny;
  ok?: z.ZodTypeAny;
  status?: number;
  tag: string;
}

function route(method: HttpMethod, path: string, spec: AddedSpec): ApiRouteDef {
  const responses: ApiResponseDef[] = [
    {
      status: spec.status ?? (spec.ok ? 200 : 204),
      description: 'Succès',
      ...(spec.ok ? { schema: spec.ok } : {}),
    },
  ];
  const request: ApiRouteDef['request'] = {};
  if (spec.params) request.params = spec.params;
  if (spec.query) request.query = spec.query;
  if (spec.body) request.body = spec.body;
  return {
    module: 'm4',
    method,
    path: `${BASE}${path}`,
    operationId: spec.op,
    summary: spec.summary,
    access: spec.access,
    ...(Object.keys(request).length > 0 ? { request } : {}),
    responses,
    tags: [spec.tag],
  };
}

const id = s.m4IdParamsSchema;
const action = s.m4ActionChallengeParamsSchema;
const items = <T extends z.ZodTypeAny>(item: T) => z.object({ items: z.array(item) }).strict();

/** Défi de signature : corps de l'action sans `esign`, réponse `SignatureChallenge`. */
function challenge(path: string, op: string, summary: string, access: string, tag: string) {
  const params = path.includes('{action}') ? action : path.includes('{id}') ? id : undefined;
  return route('post', path, {
    op,
    summary,
    access,
    ...(params ? { params } : {}),
    body: s.m4ChallengeBodySchema,
    ok: signatureChallengeSchema,
    tag,
  });
}

/** Endpoints ajoutés de M4 (35 de la décision, 2 du lot M4-26, 7 du travailleur). */
export const M4_ADDED_ROUTES: readonly ApiRouteDef[] = [
  // ───────── Lectures ─────────
  route('get', '/complaints', {
    op: 'm4ListComplaints',
    summary: 'Lister les plaintes (PII masquée sans m4.complaint.unmask_pii)',
    access: 'm4.complaint.read',
    query: z.object({ status: z.string().optional() }).strict(),
    ok: items(s.m4ComplaintSchema),
    tag: 'm4-complaints',
  }),
  route('get', '/complaints/{id}', {
    op: 'm4GetComplaint',
    summary: 'Lire une plainte',
    access: 'm4.complaint.read',
    params: id,
    ok: s.m4ComplaintSchema,
    tag: 'm4-complaints',
  }),
  route('get', '/hha/{id}', {
    op: 'm4GetHha',
    summary: 'Lire une ERS',
    access: 'm4.hha.read',
    params: id,
    ok: s.m4HhaSchema,
    tag: 'm4-hha',
  }),
  route('get', '/recalls/{id}/consignees', {
    op: 'm4ListConsignees',
    summary: 'Destinataires d’un rappel',
    access: 'm4.recall.read',
    params: id,
    ok: s.m4ConsigneeListSchema,
    tag: 'm4-recalls',
  }),
  route('get', '/recalls/{id}/frm0356', {
    op: 'm4GetFrm0356',
    summary: 'FRM-0356 prérempli (gabarit Biomed, P-14)',
    access: 'm4.recall.read',
    params: id,
    query: s.m4LangQuerySchema,
    ok: s.m4RenderedDocumentSchema,
    tag: 'm4-recalls',
  }),
  route('get', '/shortages', {
    op: 'm4ListShortages',
    summary: 'Lister les pénuries',
    access: 'm4.shortage.read',
    ok: items(s.m4ShortageSchema),
    tag: 'm4-shortages',
  }),
  route('get', '/shortages/{id}', {
    op: 'm4GetShortage',
    summary: 'Lire une pénurie et ses échéances',
    access: 'm4.shortage.read',
    params: id,
    ok: s.m4ShortageSchema,
    tag: 'm4-shortages',
  }),
  route('get', '/rsd/incidents', {
    op: 'm4ListRsdIncidents',
    summary: 'Lister les incidents RSD',
    access: 'm4.rsd_incident.read',
    query: z.object({ status: z.string().optional() }).strict(),
    ok: items(s.m4RsdIncidentSchema),
    tag: 'm4-rsd',
  }),
  route('get', '/rsd/incidents/{id}', {
    op: 'm4GetRsdIncident',
    summary: 'Lire un incident RSD',
    access: 'm4.rsd_incident.read',
    params: id,
    ok: s.m4RsdIncidentSchema,
    tag: 'm4-rsd',
  }),
  route('get', '/rsd/incidents/{id}/report', {
    op: 'm4GetRsdLossTheftReport',
    summary: 'Déclaration de perte ou de vol préremplie depuis l’incident (sans PII)',
    access: 'm4.rsd_incident.read',
    params: id,
    query: s.m4LangQuerySchema,
    ok: s.m4RenderedDocumentSchema,
    tag: 'm4-rsd',
  }),
  route('get', '/rsd/incidents/{id}/deadlines-to-waive', {
    op: 'm4ListRsdDeadlinesToWaive',
    summary: 'Échéances à déroger (perte explicable ou incident sans objet ; dérogation par M0)',
    access: 'm4.rsd_incident.read',
    params: id,
    ok: z.array(deadlineViewSchema),
    tag: 'm4-rsd',
  }),
  route('get', '/rsd/destructions/{id}', {
    op: 'm4GetDestruction',
    summary: 'Lire une destruction',
    access: 'm4.destruction.read',
    params: id,
    ok: s.m4DestructionSchema,
    tag: 'm4-rsd',
  }),
  route('get', '/rsd/monthly-reports/{id}', {
    op: 'm4GetMonthlyReport',
    summary: 'Lire un rapport mensuel RSD',
    access: 'm4.rsd_monthly_report.read',
    params: id,
    ok: s.m4MonthlyReportSchema,
    tag: 'm4-rsd',
  }),
  route('get', '/returns/{id}', {
    op: 'm4GetReturn',
    summary: 'Lire un retour',
    access: 'm4.return.read',
    params: id,
    ok: s.m4ReturnSchema,
    tag: 'm4-returns',
  }),
  route('get', '/work-items', {
    op: 'm4ListWorkItems',
    summary: 'File de travail : état, échéance (compte à rebours), responsable, prochaine action',
    access: 'm4.dashboard.read',
    ok: s.m4WorkItemListSchema,
    tag: 'm4-dashboard',
  }),

  // ───────── Défis de signature ─────────
  challenge(
    '/complaints/{id}/close/challenge',
    'm4ChallengeCloseComplaint',
    'Défi de signature de la clôture d’une plainte (approved)',
    'm4.complaint.close',
    'm4-complaints',
  ),
  challenge(
    '/hha/{id}/decide/challenge',
    'm4ChallengeDecideHha',
    'Défi de signature de la décision d’une ERS (approved)',
    'm4.hha.decide',
    'm4-hha',
  ),
  challenge(
    '/recalls/{id}/{action}/challenge',
    'm4ChallengeRecallAction',
    'Défi de signature du lancement, de la fin ou de la clôture d’un rappel (action = launch | end | close)',
    'm4.recall.manage',
    'm4-recalls',
  ),
  challenge(
    '/recalls/{id}/consignees/freeze/challenge',
    'm4ChallengeFreezeConsignees',
    'Défi de signature du gel de la liste des destinataires (approved)',
    'm4.recall.manage',
    'm4-recalls',
  ),
  challenge(
    '/rsd/incidents/{id}/{action}/challenge',
    'm4ChallengeRsdIncidentAction',
    'Défi de signature d’un incident RSD (action = not_applicable | close | amend ; corps { text })',
    'm4.rsd_incident.report',
    'm4-rsd',
  ),
  challenge(
    '/shortages/{id}/dismiss/challenge',
    'm4ChallengeDismissShortage',
    'Défi de signature du rejet d’un signal de pénurie (reviewed ; corps { justification })',
    'm4.shortage.dismiss',
    'm4-shortages',
  ),
  challenge(
    '/discontinuations/challenge',
    'm4ChallengeDiscontinuation',
    'Défi de signature d’une décision de cessation (authored)',
    'm4.discontinuation.manage',
    'm4-shortages',
  ),
  challenge(
    '/rsd/destructions/{id}/{action}/challenge',
    'm4ChallengeDestructionAction',
    'Défi de signature de la demande ou de la déclaration de destruction (action = request | declaration ; corps { docVersionId })',
    'm4.destruction.read',
    'm4-rsd',
  ),
  challenge(
    '/rsd/physical-counts/challenge',
    'm4ChallengePhysicalCount',
    'Défi de signature d’un inventaire physique',
    'm4.rsd_count.sign',
    'm4-rsd',
  ),
  challenge(
    '/rsd/monthly-reports/{id}/sign/challenge',
    'm4ChallengeSignMonthlyReport',
    'Défi de signature du rapport mensuel RSD (authored)',
    'm4.rsd_monthly_report.submit',
    'm4-rsd',
  ),
  challenge(
    '/returns/{id}/qa-decision/challenge',
    'm4ChallengeReturnQaDecision',
    'Défi de signature de la décision de l’AQ sur un retour (approved)',
    'm4.return.qa_decide',
    'm4-returns',
  ),
  challenge(
    '/written-orders/challenge',
    'm4ChallengeWrittenOrder',
    'Défi de signature d’une commande écrite RSD (approved)',
    'm4.written_order.sign',
    'm4-returns',
  ),

  // ───────── Actions ─────────
  route('post', '/complaints/{id}/capa', {
    op: 'm4DefineComplaintCapa',
    summary: 'Consigner la cause et la CAPA d’une plainte',
    access: 'm4.complaint.notify_licensor',
    params: id,
    body: s.m4ComplaintCapaBodySchema,
    ok: s.m4ComplaintSchema,
    tag: 'm4-complaints',
  }),
  route('post', '/recalls/{id}/communications', {
    op: 'm4AddRecallCommunication',
    summary: 'Joindre une communication du rappel (version de document, FR ou EN)',
    access: 'm4.recall.communicate',
    params: id,
    body: s.m4RecallCommunicationBodySchema,
    status: 201,
    ok: z.object({ id: z.string() }).passthrough(),
    tag: 'm4-recalls',
  }),
  route('post', '/recalls/{id}/phone-notice', {
    op: 'm4RecordRecallPhoneNotice',
    summary: 'Consigner l’avis téléphonique à Santé Canada (type I, QO-41)',
    access: 'm4.recall.communicate',
    params: id,
    body: s.m4PhoneNoticeBodySchema,
    ok: s.m4RecallSchema,
    tag: 'm4-recalls',
  }),
  route('post', '/recalls/{id}/final-report', {
    op: 'm4SubmitRecallFinalReport',
    summary: 'Rapport final du rappel (réconciliation figée, soumission final_30d à M6)',
    access: 'm4.recall.communicate',
    params: id,
    body: s.m4FinalReportBodySchema,
    ok: s.m4FinalReportCreatedSchema,
    tag: 'm4-recalls',
  }),
  route('post', '/rsd/monthly-reports/{id}/lines/{lineId}/incident', {
    op: 'm4AttachMonthlyLineIncident',
    summary: 'Rattacher un écart du rapport mensuel à un incident RSD',
    access: 'm4.rsd_monthly_report.generate',
    params: s.m4MonthlyLineParamsSchema,
    body: s.m4MonthlyLineIncidentBodySchema,
    ok: s.m4MonthlyReportSchema,
    tag: 'm4-rsd',
  }),
  route('post', '/rsd/loss-thresholds/{id}', {
    op: 'm4CreateLossThresholdWithId',
    summary: 'Rédiger un seuil de perte explicable avec un identifiant fourni (authored, qp_rsd)',
    access: 'm4.rsd_threshold.author',
    params: id,
    body: s.m4LossThresholdBodySchema,
    status: 201,
    ok: s.m4LossThresholdSchema,
    tag: 'm4-rsd',
  }),
  route('post', '/rsd/loss-thresholds/{id}/approve', {
    op: 'm4ApproveLossThreshold',
    summary: 'Approuver un seuil de perte (approved, AQ ; séparation des tâches)',
    access: 'm4.rsd_threshold.approve',
    params: id,
    body: s.m4EsignBodySchema,
    ok: s.m4LossThresholdSchema,
    tag: 'm4-rsd',
  }),
  // ───────── Exigences complétées (lot M4-26) ─────────
  route('post', '/rsd/loss-thresholds/{id}/challenge', {
    op: 'm4ChallengeLossThreshold',
    summary:
      'Défi de signature d’un seuil de perte (corps du seuil ; meaning = authored | approved)',
    access: 'm4.rsd_incident.read',
    params: id,
    body: s.m4ChallengeBodySchema,
    ok: signatureChallengeSchema,
    tag: 'm4-rsd',
  }),
  route('post', '/stakeholder-notices', {
    op: 'm4NotifyStakeholders',
    summary:
      'Avis à la RAMQ (M6) et aux clients (grossistes, CAG : tâches) d’une pénurie, cessation ou rappel (REQ-M4-035)',
    access: 'session',
    body: s.m4StakeholderNoticeBodySchema,
    ok: s.m4StakeholderNoticeResultSchema,
    status: 201,
    tag: 'm4-shortages',
  }),

  // ───────── Tâches du travailleur (file m4-jobs ; compte de service, lot M4-24) ─────────
  route('get', '/jobs/recall-follow-ups', {
    op: 'm4JobPendingConsignees',
    summary: 'Destinataires avisés sans accusé (relances ; identifiants seulement)',
    access: 'm4.job.run',
    ok: z.array(s.m4JobPendingConsigneeSchema),
    tag: 'm4-jobs',
  }),
  route('post', '/jobs/recall-follow-ups', {
    op: 'm4JobRecordFollowUp',
    summary: 'Consigner une relance due (tâche de M0 ; aucun envoi réel)',
    access: 'm4.job.run',
    body: s.m4JobFollowUpBodySchema,
    ok: z.object({ recorded: z.boolean() }).strict(),
    tag: 'm4-jobs',
  }),
  route('get', '/jobs/shortage-forecast', {
    op: 'm4JobForecastPresentations',
    summary: 'DIN suivis par la prévision des pénuries',
    access: 'm4.job.run',
    ok: z.array(z.string().uuid()),
    tag: 'm4-jobs',
  }),
  route('post', '/jobs/shortage-forecast', {
    op: 'm4JobRunForecast',
    summary: 'Calculer la couverture d’un DIN (signal si rupture dans 26 semaines)',
    access: 'm4.job.run',
    body: s.m4JobForecastBodySchema,
    ok: z.object({ signal: z.boolean() }).strict(),
    tag: 'm4-jobs',
  }),
  route('get', '/jobs/rsd-monthly', {
    op: 'm4JobFacilities',
    summary: 'Installations RSD (licences)',
    access: 'm4.job.run',
    ok: z.array(z.string().uuid()),
    tag: 'm4-jobs',
  }),
  route('post', '/jobs/rsd-monthly/month-end-count', {
    op: 'm4JobScheduleMonthEndCount',
    summary: 'Programmer l’inventaire physique de fin de mois',
    access: 'm4.job.run',
    body: s.m4JobMonthEndBodySchema,
    ok: z.object({ deadlineId: z.string().uuid(), dueAt: z.string() }).strict(),
    tag: 'm4-jobs',
  }),
  route('post', '/jobs/rsd-monthly/draft', {
    op: 'm4JobGenerateMonthlyDraft',
    summary: 'Brouillon du rapport mensuel RSD de la période (une fois)',
    access: 'm4.job.run',
    body: s.m4JobDraftBodySchema,
    ok: z
      .object({ generated: z.boolean(), reportId: z.string().uuid(), at: z.string().optional() })
      .strict(),
    tag: 'm4-jobs',
  }),
  route('post', '/recall-acks/{token}', {
    op: 'm4AcknowledgeRecall',
    summary: 'Accusé d’un destinataire par lien unique (public ; aucune PII rendue)',
    access: 'public',
    params: s.m4AckTokenParamsSchema,
    body: s.m4RecallAckBodySchema,
    tag: 'm4-recalls',
  }),
];
