/**
 * Catalogue des endpoints REST de M8 (`/api/v1/m8/...`, `M8_statistiques.md` §7).
 *
 * @packageDocumentation
 */
import type { z } from 'zod';
import type { ApiResponseDef, ApiRouteDef, HttpMethod } from '../api/route.js';
import type { M8EventName } from '../events/m8.js';
import type { M8PermissionCode } from './permissions.js';
import * as s from './schemas.js';

const BASE = '/api/v1/m8';

interface RouteSpec {
  op: string;
  summary: string;
  access: M8PermissionCode | 'session';
  params?: z.AnyZodObject;
  query?: z.AnyZodObject;
  body?: z.ZodTypeAny;
  ok?: z.ZodTypeAny;
  status?: number;
  okContentType?: string;
  events?: M8EventName[];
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
    module: 'm8',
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

const F = s.m8FiltersBaseSchema;

/** Routes de M8. */
export const M8_ROUTES: readonly ApiRouteDef[] = [
  route('get', '/metrics', {
    op: 'm8ListMetrics',
    summary: 'Définitions des indicateurs (formule, source, période, exclusions, version)',
    access: 'm8.definition.read',
    ok: s.m8MetricListSchema,
    tag: 'metrics',
  }),
  route('get', '/metrics/{code}/series', {
    op: 'm8GetMetricSeries',
    summary: 'Séries d’un indicateur (filtres, comparaison de périodes, petits nombres)',
    access: 'm8.dashboard.read',
    params: s.m8CodeParamsSchema,
    query: F,
    ok: s.m8MetricSeriesSchema,
    tag: 'metrics',
  }),
  route('get', '/dashboards/products', {
    op: 'm8GetProductsDashboard',
    summary: 'E1 — produits, teneurs et DIN',
    access: 'm8.dashboard.read',
    query: F,
    ok: s.m8DashboardViewSchema,
    tag: 'dashboards',
  }),
  route('get', '/dashboards/protocols', {
    op: 'm8GetProtocolsDashboard',
    summary: 'E2 — protocoles (PNF, veille, études et suivi, validation)',
    access: 'm8.dashboard.read',
    query: F,
    ok: s.m8DashboardViewSchema,
    tag: 'dashboards',
  }),
  route('get', '/dashboards/compliance', {
    op: 'm8GetComplianceDashboard',
    summary: 'E3 — conformité (délais par règle, accusés, signatures, GUI-0063)',
    access: 'm8.dashboard.read',
    query: F,
    ok: s.m8DashboardViewSchema,
    tag: 'dashboards',
  }),
  route('get', '/drilldown/{code}', {
    op: 'm8GetDrilldown',
    summary: 'Lien vers l’écran du module source (aucune donnée de détail, REQ-M8-006)',
    access: 'm8.drilldown.read',
    params: s.m8CodeParamsSchema,
    query: s.m8DrilldownQuerySchema,
    ok: s.m8DrilldownSchema,
    tag: 'dashboards',
  }),
  route('post', '/exports', {
    op: 'm8CreateExport',
    summary: 'Export CSV, XLSX ou PDF/A (petits nombres selon l’audience ; audité)',
    access: 'm8.export.internal',
    body: s.m8ExportRequestSchema,
    ok: s.m8ExportResultSchema,
    status: 201,
    events: ['stats.export.generated'],
    tag: 'exports',
  }),
  route('get', '/exports/{id}/file', {
    op: 'm8DownloadExport',
    summary: 'Télécharger un export (audité)',
    access: 'm8.export.internal',
    params: s.m8IdParamsSchema,
    okContentType: 'application/octet-stream',
    tag: 'exports',
  }),
  route('get', '/snapshots', {
    op: 'm8ListSnapshots',
    summary: 'Instantanés',
    access: 'm8.dashboard.read',
    ok: s.m8SnapshotListSchema,
    tag: 'snapshots',
  }),
  route('post', '/snapshots', {
    op: 'm8CreateSnapshot',
    summary: 'Créer un instantané (brouillon)',
    access: 'm8.snapshot.manage',
    body: s.m8SnapshotCreateSchema,
    ok: s.m8SnapshotViewSchema,
    status: 201,
    tag: 'snapshots',
  }),
  route('get', '/snapshots/{id}', {
    op: 'm8GetSnapshot',
    summary: 'Lire un instantané',
    access: 'm8.dashboard.read',
    params: s.m8IdParamsSchema,
    ok: s.m8SnapshotViewSchema,
    tag: 'snapshots',
  }),
  route('post', '/snapshots/{id}/freeze', {
    op: 'm8FreezeSnapshot',
    summary: 'Figer un instantané (valeurs, définitions, empreinte calculées côté serveur)',
    access: 'm8.snapshot.manage',
    params: s.m8IdParamsSchema,
    ok: s.m8SnapshotViewSchema,
    events: ['stats.snapshot.frozen'],
    tag: 'snapshots',
  }),
  route('post', '/snapshots/{id}/submit', {
    op: 'm8SubmitSnapshot',
    summary: 'Soumettre un instantané figé à la revue',
    access: 'm8.snapshot.manage',
    params: s.m8IdParamsSchema,
    ok: s.m8SnapshotViewSchema,
    tag: 'snapshots',
  }),
  route('post', '/snapshots/{id}/return', {
    op: 'm8ReturnSnapshot',
    summary: 'Renvoyer en brouillon (motif obligatoire)',
    access: 'm8.snapshot.sign',
    params: s.m8IdParamsSchema,
    body: s.m8ReasonSchema,
    ok: s.m8SnapshotViewSchema,
    tag: 'snapshots',
  }),
  route('post', '/snapshots/{id}/sign-challenge', {
    op: 'm8SnapshotSignChallenge',
    summary: 'Défi de signature `approved` (instantané canonique calculé côté serveur)',
    access: 'm8.snapshot.sign',
    params: s.m8IdParamsSchema,
    ok: s.m8ChallengeSchema,
    tag: 'snapshots',
  }),
  route('post', '/snapshots/{id}/sign', {
    op: 'm8SignSnapshot',
    summary: 'Signer un instantané (`approved`, signataire ≠ créateur)',
    access: 'm8.snapshot.sign',
    params: s.m8IdParamsSchema,
    body: s.m8SignSchema,
    ok: s.m8SnapshotViewSchema,
    events: ['stats.snapshot.signed'],
    tag: 'snapshots',
  }),
  route('post', '/snapshots/{id}/supersede', {
    op: 'm8SupersedeSnapshot',
    summary: 'Remplacer un instantané signé (nouvel instantané lié ; jamais de suppression)',
    access: 'm8.snapshot.supersede',
    params: s.m8IdParamsSchema,
    body: s.m8ReasonSchema,
    ok: s.m8SnapshotViewSchema,
    events: ['stats.snapshot.superseded'],
    tag: 'snapshots',
  }),
  route('get', '/exec-reports', {
    op: 'm8ListExecReports',
    summary: 'Rapports mensuels à la direction',
    access: 'm8.exec_report.read',
    ok: s.m8ExecReportListSchema,
    tag: 'exec-reports',
  }),
  route('get', '/exec-reports/{month}', {
    op: 'm8GetExecReport',
    summary: 'Rapport mensuel d’un mois',
    access: 'm8.exec_report.read',
    params: s.m8MonthParamsSchema,
    ok: s.m8ExecReportViewSchema,
    tag: 'exec-reports',
  }),
  route('post', '/exec-reports/{month}/generate', {
    op: 'm8GenerateExecReport',
    summary: 'Générer le brouillon du rapport du mois (travailleur ; idempotent)',
    access: 'm8.job.run',
    params: s.m8MonthParamsSchema,
    ok: s.m8ExecReportViewSchema,
    tag: 'exec-reports',
  }),
  route('post', '/exec-reports/{month}/sign-challenge', {
    op: 'm8ExecReportSignChallenge',
    summary: 'Défi de signature du rapport mensuel',
    access: 'm8.exec_report.sign',
    params: s.m8MonthParamsSchema,
    body: s.m8ExecReportChallengeRequestSchema,
    ok: s.m8ChallengeSchema,
    tag: 'exec-reports',
  }),
  route('post', '/exec-reports/{month}/sign', {
    op: 'm8SignExecReport',
    summary: 'Signer le rapport mensuel (`authored`, `reviewed`, `approved`)',
    access: 'm8.exec_report.sign',
    params: s.m8MonthParamsSchema,
    body: s.m8ExecReportSignSchema,
    ok: s.m8ExecReportViewSchema,
    events: ['stats.exec_report.approved'],
    tag: 'exec-reports',
  }),
  route('post', '/exec-reports/{month}/distribute', {
    op: 'm8DistributeExecReport',
    summary: 'Diffuser le rapport approuvé à `executive_reader` (notification interne)',
    access: 'm8.exec_report.distribute',
    params: s.m8MonthParamsSchema,
    ok: s.m8ExecReportViewSchema,
    events: ['stats.exec_report.distributed'],
    tag: 'exec-reports',
  }),
  route('post', '/metric-definitions', {
    op: 'm8DraftMetricDefinition',
    summary: 'Rédiger une nouvelle version de définition',
    access: 'm8.definition.author',
    body: s.m8DefinitionDraftSchema,
    ok: s.m8MetricDefinitionViewSchema,
    status: 201,
    tag: 'metrics',
  }),
  route('post', '/metric-definitions/{id}/submit', {
    op: 'm8SubmitMetricDefinition',
    summary: 'Soumettre une définition à l’approbation',
    access: 'm8.definition.author',
    params: s.m8IdParamsSchema,
    ok: s.m8MetricDefinitionViewSchema,
    tag: 'metrics',
  }),
  route('post', '/metric-definitions/{id}/approve-challenge', {
    op: 'm8MetricDefinitionChallenge',
    summary: 'Défi de signature `approved` d’une définition (QA)',
    access: 'm8.definition.approve',
    params: s.m8IdParamsSchema,
    ok: s.m8ChallengeSchema,
    tag: 'metrics',
  }),
  route('post', '/metric-definitions/{id}/approve', {
    op: 'm8ApproveMetricDefinition',
    summary: 'Approuver une définition (signature `approved` de la QA)',
    access: 'm8.definition.approve',
    params: s.m8IdParamsSchema,
    body: s.m8SignSchema,
    ok: s.m8MetricDefinitionViewSchema,
    events: ['stats.metric_definition.approved'],
    tag: 'metrics',
  }),
];
