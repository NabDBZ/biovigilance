/**
 * Catalogue des endpoints REST de M7 (`/api/v1/m7/...`, `M7_qualite_validation.md` §7). Les
 * lignes « CRUD » donnent une liste, une création, une lecture et une modification (jamais de
 * suppression physique d'un enregistrement réglementé) ; les actions groupées
 * (`(submit|approve|…)`, `(assess|notify|close)`) sont un paramètre de chemin `{action}`.
 * `/inspector/unmask` est retiré (doublon de M0, INT-08) ; les sessions inspecteur sont
 * déléguées à `POST /api/v1/m0/inspection-sessions`.
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '../common.js';
import { signatureChallengeSchema } from '../esign.js';
import { z } from 'zod';
import { pageSchema } from '../common.js';
import type { ApiResponseDef, ApiRouteDef, HttpMethod } from '../api/route.js';
import type { M7EventName } from '../events/m7/index.js';
import type { M7PermissionCode } from './permissions.js';
import * as s from './schemas.js';

const BASE = '/api/v1/m7';

interface RouteSpec {
  op: string;
  summary: string;
  access: M7PermissionCode;
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  ok?: z.ZodType;
  status?: number;
  okContentType?: string;
  events?: M7EventName[];
  tag: string;
}

function route(method: HttpMethod, path: string, spec: RouteSpec): ApiRouteDef {
  const responses: ApiResponseDef[] = [
    {
      status: spec.status ?? (spec.ok || spec.okContentType ? 200 : 204),
      description: 'Succès',
      ...(spec.ok ? { schema: spec.ok } : {}),
      ...(spec.okContentType ? { contentType: spec.okContentType } : {}),
    },
  ];
  const request: ApiRouteDef['request'] = {};
  if (spec.params) request.params = spec.params;
  if (spec.query) request.query = spec.query;
  if (spec.body) request.body = spec.body;
  return {
    module: 'm7',
    method,
    path: `${BASE}${path}`,
    operationId: spec.op,
    summary: spec.summary,
    access: spec.access,
    ...(Object.keys(request).length > 0 ? { request } : {}),
    responses,
    ...(spec.events ? { events: spec.events } : {}),
    tags: [spec.tag],
  };
}

const id = s.m7IdParamsSchema;

/** Routes « CRUD » d'une ressource (liste, création, lecture, modification). */
function crud(
  path: string,
  name: string,
  tag: string,
  access: { read: M7PermissionCode; write: M7PermissionCode },
  body: z.ZodType,
  view: z.ZodType,
  opts: { patch?: z.ZodType; createEvents?: M7EventName[]; parent?: z.ZodObject } = {},
): ApiRouteDef[] {
  const params = opts.parent;
  return [
    route('get', path, {
      op: `m7List${name}s`,
      summary: `Lister : ${name}`,
      access: access.read,
      ...(params ? { params } : {}),
      ok: pageSchema(view),
      tag,
    }),
    route('post', path, {
      op: `m7Create${name}`,
      summary: `Créer : ${name}`,
      access: access.write,
      ...(params ? { params } : {}),
      body,
      ok: view,
      status: 201,
      ...(opts.createEvents ? { events: opts.createEvents } : {}),
      tag,
    }),
    ...(params
      ? []
      : [
          route('get', `${path}/{id}`, {
            op: `m7Get${name}`,
            summary: `Lire : ${name}`,
            access: access.read,
            params: id,
            ok: view,
            tag,
          }),
          route('patch', `${path}/{id}`, {
            op: `m7Patch${name}`,
            summary: `Modifier : ${name} (motif ; aucune suppression physique)`,
            access: access.write,
            params: id,
            body: opts.patch ?? body,
            ok: view,
            tag,
          }),
        ]),
  ];
}

const read = 'm7.validation.read' as const;

/** Revues d'exploitation (§7 : `/periodic-reviews`, `/audit-trail-reviews`, `/access-reviews`, `/restore-tests`). */
const REVIEW_PATHS = [
  ['/periodic-reviews', 'PeriodicReview'],
  ['/audit-trail-reviews', 'AuditTrailReview'],
  ['/access-reviews', 'AccessReview'],
  ['/restore-tests', 'RestoreTest'],
] as const;

/** Endpoints REST de M7 (§7). */
export const M7_ROUTES: readonly ApiRouteDef[] = [
  // ───────── Inventaire et risques ─────────
  ...crud(
    '/systems',
    'System',
    'systems',
    { read, write: 'm7.system.manage' },
    s.m7SystemBodySchema,
    s.m7SystemSchema,
    {
      patch: partialNoDefaults(s.m7SystemBodySchema).strict(),
      createEvents: ['validation.system.updated'],
    },
  ),
  ...crud(
    '/systems/{id}/risk-assessments',
    'RiskAssessment',
    'systems',
    { read, write: 'm7.risk_assessment.manage' },
    s.m7RiskAssessmentBodySchema,
    s.m7RiskAssessmentSchema,
    { parent: id },
  ),
  // ───────── Exigences, tests, versions ─────────
  route('post', '/requirements/sync', {
    op: 'm7SyncRequirements',
    summary: 'Synchroniser les REQ depuis les specs (compte CI)',
    access: 'm7.ci.sync',
    body: s.m7RequirementsSyncBodySchema,
    ok: s.m7RequirementsSyncResultSchema,
    events: ['validation.requirement.changed'],
    tag: 'validation',
  }),
  route('get', '/requirements', {
    op: 'm7ListRequirements',
    summary: 'Registre des exigences et couverture',
    access: read,
    query: s.m7RequirementListQuerySchema,
    ok: pageSchema(s.m7RequirementSchema),
    tag: 'validation',
  }),
  route('post', '/tests/sync', {
    op: 'm7SyncTests',
    summary: 'Ingérer les cas de test et les rapports JUnit (compte CI)',
    access: 'm7.ci.sync',
    body: s.m7TestsSyncBodySchema,
    ok: s.m7TestsSyncResultSchema,
    events: ['validation.tests.ingested'],
    tag: 'validation',
  }),
  route('post', '/releases', {
    op: 'm7CreateRelease',
    summary: 'Créer une version candidate (compte CI)',
    access: 'm7.ci.sync',
    body: s.m7ReleaseCreateBodySchema,
    ok: s.m7ReleaseSchema,
    status: 201,
    events: ['validation.release.created'],
    tag: 'validation',
  }),
  route('post', '/releases/{id}/traceability', {
    op: 'm7GenerateTraceability',
    summary: 'Générer la matrice de traçabilité (JSON, CSV, DOCX/PDF-A)',
    access: 'm7.ci.sync',
    params: id,
    ok: s.m7TraceabilitySnapshotSchema,
    status: 201,
    events: ['validation.traceability.generated'],
    tag: 'validation',
  }),
  route('get', '/releases/{id}/gate', {
    op: 'm7GetReleaseGate',
    summary: 'Barrière de mise en production (VSR, EFVP, REQ non couverts)',
    access: 'm7.release.gate',
    params: id,
    ok: s.m7ReleaseGateSchema,
    tag: 'validation',
  }),
  route('post', '/releases/{id}/vsr/sign', {
    op: 'm7SignVsr',
    summary: 'Signer le VSR (`approved`, AQ)',
    access: 'm7.vsr.approve',
    params: id,
    body: s.m7VsrSignBodySchema,
    ok: s.m7ReleaseSchema,
    events: ['validation.release.approved'],
    tag: 'validation',
  }),
  route('post', '/connectors/{channel}/qualify', {
    op: 'm7QualifyConnector',
    summary: 'Qualifier un connecteur de transmission (consommé par M6)',
    access: 'm7.connector.qualify',
    params: s.m7ChannelParamsSchema,
    body: s.m7ConnectorQualifyBodySchema,
    ok: s.m7ConnectorQualificationSchema,
    events: ['validation.connector.qualified'],
    tag: 'validation',
  }),
  route('get', '/manual-tests/executions', {
    op: 'm7ListManualExecutions',
    summary: 'Exécutions des tests manuels',
    access: read,
    ok: pageSchema(s.m7TestExecutionSchema),
    tag: 'validation',
  }),
  route('post', '/manual-tests/executions', {
    op: 'm7RecordManualExecution',
    summary: 'Consigner une exécution OQ/PQ (exécutant ≠ approbateur)',
    access: 'm7.test.execute',
    body: s.m7ManualExecutionBodySchema,
    ok: s.m7TestExecutionSchema,
    status: 201,
    tag: 'validation',
  }),
  route('patch', '/manual-tests/executions/{id}', {
    op: 'm7PatchManualExecution',
    summary: 'Compléter une exécution (preuves, résultat)',
    access: 'm7.test.execute',
    params: id,
    body: partialNoDefaults(s.m7ManualExecutionBodySchema).strict(),
    ok: s.m7TestExecutionSchema,
    tag: 'validation',
  }),
  // ───────── Changements ─────────
  ...crud(
    '/changes',
    'Change',
    'changes',
    { read, write: 'm7.change.create' },
    s.m7ChangeCreateBodySchema,
    s.m7ChangeSchema,
    {
      patch: s.m7ChangePatchBodySchema,
    },
  ),
  route('post', '/changes/{id}/impact', {
    op: 'm7AnalyzeChangeImpact',
    summary: 'Analyse d’impact : REQ touchés et tests de régression (matrice, registre 04 §2)',
    access: 'm7.change.assess',
    params: id,
    body: s.m7ChangeImpactBodySchema,
    ok: s.m7ChangeImpactSchema,
    tag: 'changes',
  }),
  route('post', '/changes/{id}/sign-challenge', {
    op: 'm7CreateChangeSignChallenge',
    summary: 'Défi de signature `approved` d’un changement (instantané calculé par M7, §3.2)',
    access: 'm7.change.approve',
    params: id,
    ok: signatureChallengeSchema,
    status: 201,
    tag: 'changes',
  }),
  route('post', '/changes/{id}/{action}', {
    op: 'm7ActOnChange',
    summary: 'Soumettre, approuver, refuser, vérifier, mettre en production ou clore (§3.2)',
    access: 'm7.change.approve',
    params: s.m7ChangeActionParamsSchema,
    body: s.m7ChangeActionBodySchema,
    ok: s.m7ChangeSchema,
    events: ['quality.change.status_changed'],
    tag: 'changes',
  }),
  // ───────── Déviations et CAPA ─────────
  ...crud(
    '/deviations',
    'Deviation',
    'quality',
    { read, write: 'm7.deviation.open' },
    s.m7DeviationCreateBodySchema,
    s.m7DeviationSchema,
    { patch: s.m7DeviationPatchBodySchema, createEvents: ['quality.deviation.opened'] },
  ),
  route('post', '/deviations/{id}/sign-challenge', {
    op: 'm7CreateDeviationSignChallenge',
    summary:
      'Défi de signature `approved` d’une décision sur une déviation (conclusion, clôture, approbation préalable ; §3.3)',
    access: 'm7.deviation.investigate',
    params: id,
    body: s.m7DeviationSignChallengeBodySchema,
    ok: signatureChallengeSchema,
    status: 201,
    tag: 'quality',
  }),
  route('post', '/deviations/{id}/{action}', {
    op: 'm7ActOnPlannedDeviation',
    summary: 'Approuver (avant application) ou appliquer une déviation planifiée (REQ-M7-027)',
    access: 'm7.deviation.open',
    params: s.m7DeviationActionParamsSchema,
    body: s.m7DeviationActionBodySchema,
    ok: s.m7DeviationSchema,
    tag: 'quality',
  }),
  ...crud(
    '/capas',
    'Capa',
    'quality',
    { read, write: 'm7.capa.manage' },
    s.m7CapaCreateBodySchema,
    s.m7CapaSchema,
    {
      patch: s.m7CapaPatchBodySchema,
    },
  ),
  route('post', '/capas/{id}/sign-challenge', {
    op: 'm7CreateCapaSignChallenge',
    summary: 'Défi de signature `approved` d’une CAPA (approbation du plan ou clôture ; §3.3)',
    access: 'm7.capa.manage',
    params: id,
    body: s.m7CapaSignChallengeBodySchema,
    ok: signatureChallengeSchema,
    status: 201,
    tag: 'quality',
  }),
  // ───────── PNF et formation ─────────
  ...crud(
    '/sops',
    'Sop',
    'sops',
    { read, write: 'm7.sop.manage' },
    s.m7SopBodySchema,
    s.m7SopSchema,
    {
      patch: partialNoDefaults(s.m7SopBodySchema).strict(),
    },
  ),
  route('post', '/sops/catalogue', {
    op: 'm7LoadSopCatalogue',
    summary: 'Charger la bibliothèque des 49 PNF du §10.2 (idempotent, audité)',
    access: 'm7.sop.manage',
    ok: s.m7SopCatalogueLoadSchema,
    tag: 'sops',
  }),
  route('post', '/sops/{id}/effective', {
    op: 'm7MakeSopEffective',
    summary: 'Mettre une version de PNF en vigueur (attributions de formation)',
    access: 'm7.sop.manage',
    params: id,
    body: s.m7SopEffectiveBodySchema,
    ok: s.m7SopSchema,
    events: ['quality.sop.effective', 'training.assignment.created'],
    tag: 'sops',
  }),
  route('get', '/training/matrix', {
    op: 'm7GetTrainingMatrix',
    summary: 'Matrice rôle × PNF',
    access: 'm7.training_matrix.manage',
    ok: s.m7TrainingMatrixSchema,
    tag: 'training',
  }),
  route('put', '/training/matrix', {
    op: 'm7PutTrainingMatrix',
    summary: 'Remplacer la matrice rôle × PNF',
    access: 'm7.training_matrix.manage',
    body: s.m7TrainingMatrixSchema,
    ok: s.m7TrainingMatrixSchema,
    events: ['training.matrix.updated'],
    tag: 'training',
  }),
  route('get', '/training/me', {
    op: 'm7GetMyTraining',
    summary: 'Mes formations',
    access: 'm7.training.attest',
    ok: pageSchema(s.m7TrainingAssignmentSchema),
    tag: 'training',
  }),
  route('post', '/training/assignments/{id}/complete', {
    op: 'm7CompleteTraining',
    summary: 'Attester une formation (signature `acknowledged`)',
    access: 'm7.training.attest',
    params: id,
    body: s.m7TrainingCompleteBodySchema,
    ok: s.m7TrainingAssignmentSchema,
    events: ['training.assignment.completed'],
    tag: 'training',
  }),
  // ───────── Qualifications, fournisseurs, audits ─────────
  ...crud(
    '/qualifications',
    'Qualification',
    'quality',
    { read, write: 'm7.supplier.manage' },
    s.m7QualificationBodySchema,
    s.m7QualificationSchema,
    { patch: partialNoDefaults(s.m7QualificationBodySchema).strict() },
  ),
  ...crud(
    '/suppliers',
    'Supplier',
    'quality',
    { read, write: 'm7.supplier.manage' },
    s.m7SupplierBodySchema,
    s.m7SupplierSchema,
    {
      patch: partialNoDefaults(s.m7SupplierBodySchema).strict(),
    },
  ),
  ...crud(
    '/audits',
    'Audit',
    'quality',
    { read, write: 'm7.audit.manage' },
    s.m7AuditBodySchema,
    s.m7AuditSchema,
    {
      patch: partialNoDefaults(s.m7AuditBodySchema).strict(),
    },
  ),
  ...crud(
    '/audits/{id}/findings',
    'AuditFinding',
    'quality',
    { read, write: 'm7.audit.manage' },
    s.m7AuditFindingBodySchema,
    s.m7AuditFindingSchema,
    { parent: id, createEvents: ['quality.audit.finding_created'] },
  ),
  // ───────── Revues d'exploitation ─────────
  ...REVIEW_PATHS.flatMap(([path, name]) => [
    route('get', path, {
      op: `m7List${name}s`,
      summary: `Lister : ${name}`,
      access: 'm7.review.manage',
      ok: pageSchema(s.m7ReviewSchema),
      tag: 'reviews',
    }),
    route('post', path, {
      op: `m7Record${name}`,
      summary: `Consigner : ${name} (marque l’échéance \`met\`)`,
      access: 'm7.review.manage',
      body: s.m7ReviewBodySchema,
      ok: s.m7ReviewSchema,
      status: 201,
      events: ['validation.periodic_review.completed'],
      tag: 'reviews',
    }),
  ]),
  // ───────── Inspections ─────────
  ...crud(
    '/inspections',
    'Inspection',
    'inspections',
    { read: 'm7.inspection.manage', write: 'm7.inspection.manage' },
    s.m7InspectionBodySchema,
    s.m7InspectionSchema,
    { patch: partialNoDefaults(s.m7InspectionBodySchema).strict() },
  ),
  ...crud(
    '/inspections/{id}/requests',
    'InspectorRequest',
    'inspections',
    { read: 'm7.inspection.manage', write: 'm7.inspection.manage' },
    s.m7InspectorRequestBodySchema,
    s.m7InspectorRequestSchema,
    { parent: id },
  ),
  ...crud(
    '/inspections/{id}/observations',
    'Observation',
    'inspections',
    { read: 'm7.inspection.manage', write: 'm7.inspection.manage' },
    s.m7ObservationBodySchema,
    s.m7ObservationSchema,
    { parent: id, createEvents: ['inspection.observation.recorded'] },
  ),
  route('post', '/inspector-requests/{id}/provide', {
    op: 'm7ProvideInspectorRequest',
    summary: 'Fournir une demande de l’inspecteur (échéance de 72 h respectée)',
    access: 'm7.inspection.manage',
    params: id,
    body: s.m7InspectorRequestProvideBodySchema,
    ok: s.m7InspectorRequestSchema,
    tag: 'inspections',
  }),
  route('post', '/sessions/{id}/copies', {
    op: 'm7IssueInspectorCopy',
    summary: 'Remettre une copie conforme avec filigrane à l’inspecteur (métadonnées, historique)',
    access: 'm7.inspector_session.open',
    params: id,
    body: s.m7InspectorCopyBodySchema,
    ok: s.m7InspectorCopySchema,
    tag: 'inspections',
  }),
  route('post', '/inspections/{id}/sessions', {
    op: 'm7OpenInspectorSession',
    summary: 'Ouvrir une session inspecteur (déléguée à M0, INT-08)',
    access: 'm7.inspector_session.open',
    params: id,
    body: s.m7InspectorSessionBodySchema,
    ok: s.m7InspectorSessionSchema,
    status: 201,
    events: ['inspection.session.started'],
    tag: 'inspections',
  }),
  route('delete', '/sessions/{id}', {
    op: 'm7RevokeInspectorSession',
    summary: 'Révoquer une session inspecteur (la trace est conservée)',
    access: 'm7.inspector_session.open',
    params: id,
    ok: s.m7InspectorSessionSchema,
    events: ['inspection.session.revoked'],
    tag: 'inspections',
  }),
  route('get', '/dossiers', {
    op: 'm7ListDossiers',
    summary: 'Dossiers de M7 : état, échéance, responsable, prochaine action',
    access: read,
    query: s.m7DossierQuerySchema,
    ok: pageSchema(s.m7DossierSchema),
    tag: 'dashboards',
  }),
  route('get', '/dashboards/gvp', {
    op: 'm7GetGvpDashboard',
    summary: 'Indicateurs GUI-0063 (agrégés, sans PII, `asOf`)',
    access: 'm7.gvp_dashboard.read',
    query: s.m7GvpDashboardQuerySchema,
    ok: s.m7GvpDashboardSchema,
    tag: 'dashboards',
  }),
  // ───────── Confidentialité ─────────
  ...crud(
    '/privacy/efvp',
    'Efvp',
    'privacy',
    { read: 'm7.efvp.manage', write: 'm7.efvp.manage' },
    s.m7EfvpBodySchema,
    s.m7EfvpSchema,
    {
      patch: partialNoDefaults(s.m7EfvpBodySchema).strict(),
    },
  ),
  route('post', '/privacy/efvp/{id}/approve', {
    op: 'm7ApproveEfvp',
    summary: 'Approuver une EFVP (signature `approved`)',
    access: 'm7.efvp.manage',
    params: id,
    body: s.m7EsignBodySchema,
    ok: s.m7EfvpSchema,
    events: ['privacy.efvp.approved'],
    tag: 'privacy',
  }),
  ...crud(
    '/privacy/transfers',
    'Transfer',
    'privacy',
    { read: 'm7.efvp.manage', write: 'm7.efvp.manage' },
    s.m7TransferBodySchema,
    s.m7TransferSchema,
    { patch: partialNoDefaults(s.m7TransferBodySchema).strict() },
  ),
  route('get', '/privacy/incidents', {
    op: 'm7ListPrivacyIncidents',
    summary: 'Registre des incidents de confidentialité (textes masqués)',
    access: 'm7.privacy_incident.read',
    ok: pageSchema(s.m7IncidentSchema),
    tag: 'privacy',
  }),
  route('get', '/privacy/incidents/{id}', {
    op: 'm7GetPrivacyIncident',
    summary: 'Incident de confidentialité',
    access: 'm7.privacy_incident.read',
    params: id,
    ok: s.m7IncidentSchema,
    tag: 'privacy',
  }),
  route('post', '/privacy/incidents', {
    op: 'm7ReportPrivacyIncident',
    summary: 'Signaler un incident de confidentialité (tout employé)',
    access: 'm7.privacy_incident.report',
    body: s.m7IncidentReportBodySchema,
    ok: z.object({ incidentId: s.m7IncidentSchema.shape.id }).strict(),
    status: 201,
    events: ['privacy.incident.reported'],
    tag: 'privacy',
  }),
  route('post', '/privacy/incidents/{id}/{action}', {
    op: 'm7ActOnPrivacyIncident',
    summary: 'Évaluer, aviser (CAI par M6, personnes) ou clore un incident',
    access: 'm7.privacy_incident.manage',
    params: s.m7IncidentActionParamsSchema,
    body: s.m7IncidentActionBodySchema,
    ok: s.m7IncidentSchema,
    events: ['privacy.incident.serious_harm_assessed'],
    tag: 'privacy',
  }),
  route('get', '/privacy/register/export', {
    op: 'm7ExportPrivacyRegister',
    summary: 'Exporter le registre (PDF/A + CSV, pour la CAI ; audité)',
    access: 'm7.privacy_register.export',
    okContentType: 'application/zip',
    tag: 'privacy',
  }),
  // ───────── Continuité ─────────
  route('post', '/continuity/activations', {
    op: 'm7ActivateContinuity',
    summary: 'Activer le plan de continuité (N1, N2, N3)',
    access: 'm7.continuity.manage',
    body: s.m7ContinuityActivationBodySchema,
    ok: s.m7ContinuityActivationSchema,
    status: 201,
    events: ['continuity.plan.activated'],
    tag: 'continuity',
  }),
  route('patch', '/continuity/activations/{id}/close', {
    op: 'm7CloseContinuity',
    summary: 'Clore l’activation (saisie rétrospective, rapprochement, déviation)',
    access: 'm7.continuity.manage',
    params: id,
    body: s.m7ContinuityCloseBodySchema,
    ok: s.m7ContinuityActivationSchema,
    events: ['continuity.plan.deactivated'],
    tag: 'continuity',
  }),
  route('post', '/continuity/activations/{id}/retro-entries', {
    op: 'm7RecordRetroEntry',
    summary: 'Consigner une saisie rétrospective (`retro_entry`)',
    access: 'm7.continuity.manage',
    params: id,
    body: s.m7RetroEntryBodySchema,
    ok: s.m7RetroEntrySchema,
    status: 201,
    tag: 'continuity',
  }),
  route('post', '/continuity/retro-entries/{id}/verify', {
    op: 'm7VerifyRetroEntry',
    summary: 'Vérification par une seconde personne (Annexe 11 §6)',
    access: 'm7.continuity.manage',
    params: id,
    ok: s.m7RetroEntrySchema,
    tag: 'continuity',
  }),
  route('post', '/continuity/activations/{id}/reconciliation', {
    op: 'm7SignReconciliation',
    summary: 'Signer le rapport de rapprochement (toutes les saisies vérifiées)',
    access: 'm7.continuity.manage',
    params: id,
    body: s.m7ReconciliationBodySchema,
    ok: s.m7ContinuityActivationSchema,
    tag: 'continuity',
  }),
  route('post', '/continuity/tests', {
    op: 'm7RecordContinuityTest',
    summary: 'Consigner un test du plan de continuité (`M7_CONTINUITY_TEST`)',
    access: 'm7.continuity.manage',
    body: s.m7ContinuityTestBodySchema,
    ok: z.object({ id: s.m7RetroEntrySchema.shape.id }).strict(),
    status: 201,
    tag: 'continuity',
  }),
  route('get', '/continuity/offline-kit', {
    op: 'm7GetOfflineKit',
    summary: 'Trousse hors ligne (PDF/A chiffré ; audité)',
    access: 'm7.offline_kit.read',
    okContentType: 'application/pdf',
    tag: 'continuity',
  }),
];
