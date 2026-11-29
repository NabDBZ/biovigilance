/**
 * Catalogue des endpoints REST de M5 (`/api/v1/m5/...`, `M5_veille_homologations.md` §7). Les
 * lignes groupées du §7 (`GET/POST/PATCH`, `{submit|sign|distribute}`) donnent une route par méthode ou par
 * action ; `screen ; assess ; plan ; close` est un paramètre de chemin (`{action}`). Aucune PII dans les URL ni dans les chaînes de requête.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { pageSchema } from '../common.js';
import type { ApiResponseDef, ApiRouteDef, HttpMethod } from '../api/route.js';
import type { M5EventName } from '../events/m5/index.js';
import type { M5PermissionCode } from './permissions.js';
import * as s from './schemas.js';

const BASE = '/api/v1/m5';

interface RouteSpec {
  op: string;
  summary: string;
  access: M5PermissionCode;
  params?: z.AnyZodObject;
  query?: z.AnyZodObject;
  body?: z.ZodTypeAny;
  ok?: z.ZodTypeAny;
  status?: number;
  okContentType?: string;
  events?: M5EventName[];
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
    module: 'm5',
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

const id = s.m5IdParamsSchema;

/** Endpoints REST de M5 (§7). */
export const M5_ROUTES: readonly ApiRouteDef[] = [
  // ───────── Tableau de bord et produits ─────────
  route('get', '/dashboard', {
    op: 'm5GetDashboard',
    summary: 'Matrice produits × autorisations, jalons et indicateurs (agrégé, `asOf`)',
    access: 'm5.dashboard.read',
    query: s.m5DashboardQuerySchema,
    ok: s.m5DashboardSchema,
    tag: 'dashboard',
  }),
  route('get', '/products/{id}/registration', {
    op: 'm5GetProductRegistration',
    summary: 'Enregistrement d’un produit : teneurs, DIN, autorisations, étiquetage (lu par M2)',
    access: 'm5.authorization.read',
    params: id,
    ok: s.m5ProductRegistrationSchema,
    tag: 'authorizations',
  }),
  // ───────── Autorisations ─────────
  route('get', '/authorizations', {
    op: 'm5ListAuthorizations',
    summary: 'Autorisations',
    access: 'm5.authorization.read',
    query: s.m5AuthorizationListQuerySchema,
    ok: pageSchema(s.m5AuthorizationSchema),
    tag: 'authorizations',
  }),
  route('post', '/authorizations', {
    op: 'm5CreateAuthorization',
    summary: 'Créer une autorisation (frais et norme calculés)',
    access: 'm5.authorization.write',
    body: s.m5AuthorizationCreateBodySchema,
    ok: s.m5AuthorizationSchema,
    status: 201,
    events: ['homologation.authorization.created'],
    tag: 'authorizations',
  }),
  route('patch', '/authorizations/{id}', {
    op: 'm5PatchAuthorization',
    summary: 'Modifier une autorisation (motif)',
    access: 'm5.authorization.write',
    params: id,
    body: s.m5AuthorizationPatchBodySchema,
    ok: s.m5AuthorizationSchema,
    events: ['homologation.authorization.updated'],
    tag: 'authorizations',
  }),
  route('post', '/authorizations/{id}/transitions', {
    op: 'm5TransitionAuthorization',
    summary: 'Transition d’état (§3.2) ; échéances créées',
    access: 'm5.authorization.transition',
    params: id,
    body: s.m5AuthorizationTransitionBodySchema,
    ok: s.m5AuthorizationSchema,
    events: [
      'homologation.authorization.status_changed',
      'homologation.authorization.issued',
      'homologation.authorization.refused',
    ],
    tag: 'authorizations',
  }),
  route('post', '/authorizations/{id}/clock-events', {
    op: 'm5CreateClockEvent',
    summary: 'Arrêt ou reprise de l’horloge de norme',
    access: 'm5.authorization.write',
    params: id,
    body: s.m5ClockEventBodySchema,
    ok: s.m5AuthorizationSchema,
    events: ['homologation.standard_clock.changed'],
    tag: 'authorizations',
  }),
  route('post', '/authorizations/from-template', {
    op: 'm5CreateAuthorizationsFromTemplate',
    summary: 'Créer les autorisations d’un produit depuis le gabarit (§5.3)',
    access: 'm5.authorization.write',
    body: s.m5FromTemplateBodySchema,
    ok: z.array(s.m5AuthorizationSchema),
    status: 201,
    events: ['homologation.authorization.created'],
    tag: 'authorizations',
  }),
  // ───────── Plans de référence et jalons ─────────
  route('get', '/baselines', {
    op: 'm5ListBaselines',
    summary: 'Plans de référence',
    access: 'm5.dashboard.read',
    query: s.m5BaselineListQuerySchema,
    ok: pageSchema(s.m5BaselineSchema),
    tag: 'baselines',
  }),
  route('get', '/baselines/{id}/milestones', {
    op: 'm5ListBaselineMilestones',
    summary: 'Jalons : référence, prévision, réel, écart',
    access: 'm5.dashboard.read',
    params: id,
    ok: pageSchema(s.m5MilestoneSchema),
    tag: 'baselines',
  }),
  route('post', '/baselines/{id}/freeze', {
    op: 'm5FreezeBaseline',
    summary: 'Geler le plan de référence (signature `approved`)',
    access: 'm5.baseline.freeze',
    params: id,
    body: s.m5BaselineFreezeBodySchema,
    ok: s.m5BaselineSchema,
    events: ['homologation.baseline.frozen'],
    tag: 'baselines',
  }),
  route('post', '/baselines/{id}/rebaseline', {
    op: 'm5Rebaseline',
    summary: 'Nouvelle version de référence (motif)',
    access: 'm5.baseline.freeze',
    params: id,
    body: s.m5RebaselineBodySchema,
    ok: s.m5BaselineSchema,
    status: 201,
    events: ['homologation.baseline.created'],
    tag: 'baselines',
  }),
  route('patch', '/milestones/{id}', {
    op: 'm5PatchMilestone',
    summary: 'Mettre à jour un jalon (successeurs recalculés)',
    access: 'm5.milestone.write',
    params: id,
    body: s.m5MilestonePatchBodySchema,
    ok: s.m5MilestonePatchResultSchema,
    events: ['homologation.milestone.slipped', 'homologation.milestone.completed'],
    tag: 'baselines',
  }),
  route('get', '/milestones/critical-path', {
    op: 'm5GetCriticalPath',
    summary: 'Chemin critique et marge',
    access: 'm5.dashboard.read',
    query: s.m5CriticalPathQuerySchema,
    ok: s.m5CriticalPathSchema,
    tag: 'baselines',
  }),
  // ───────── Concédants ─────────
  route('get', '/licensor-deals', {
    op: 'm5ListLicensorDeals',
    summary: 'Pipeline des concédants (financier filtré, contacts masqués)',
    access: 'm5.deal.read',
    ok: pageSchema(s.m5LicensorDealSchema),
    tag: 'licensors',
  }),
  route('get', '/licensor-deals/{id}', {
    op: 'm5GetLicensorDeal',
    summary: 'Fiche d’un concédant',
    access: 'm5.deal.read',
    params: id,
    ok: s.m5LicensorDealSchema,
    tag: 'licensors',
  }),
  route('post', '/licensor-deals', {
    op: 'm5CreateLicensorDeal',
    summary: 'Créer une fiche de concédant',
    access: 'm5.deal.write',
    body: s.m5LicensorDealCreateBodySchema,
    ok: s.m5LicensorDealSchema,
    status: 201,
    tag: 'licensors',
  }),
  route('patch', '/licensor-deals/{id}', {
    op: 'm5PatchLicensorDeal',
    summary: 'Modifier une fiche (étape, offre, contacts)',
    access: 'm5.deal.write',
    params: id,
    body: s.m5LicensorDealPatchBodySchema,
    ok: s.m5LicensorDealSchema,
    events: ['homologation.licensor_deal.stage_changed'],
    tag: 'licensors',
  }),
  route('post', '/licensor-deals/{id}/diligence/{itemCode}', {
    op: 'm5UpdateDiligenceItem',
    summary: 'Mettre à jour un élément de diligence',
    access: 'm5.deal.write',
    params: s.m5DiligenceParamsSchema,
    body: s.m5DiligenceBodySchema,
    ok: s.m5LicensorDealSchema,
    tag: 'licensors',
  }),
  route('get', '/licensor-deals/compare', {
    op: 'm5CompareLicensorDeals',
    summary: 'Comparer les offres (coût effectif, seuils)',
    access: 'm5.deal.financials',
    query: s.m5DealCompareQuerySchema,
    ok: s.m5DealComparisonSchema,
    tag: 'licensors',
  }),
  // ───────── Référentiels ─────────
  route('get', '/reference/{kind}', {
    op: 'm5ListReferenceVersions',
    summary: 'Versions de frais ou de normes de service',
    access: 'm5.dashboard.read',
    params: s.m5ReferenceKindParamsSchema,
    ok: pageSchema(s.m5ReferenceVersionSchema),
    tag: 'reference',
  }),
  route('post', '/reference/{kind}', {
    op: 'm5ProposeReferenceVersion',
    summary: 'Proposer une version de frais ou de norme',
    access: 'm5.reference.propose',
    params: s.m5ReferenceKindParamsSchema,
    body: s.m5ReferenceProposeBodySchema,
    ok: s.m5ReferenceVersionSchema,
    status: 201,
    events: ['homologation.reference.proposed'],
    tag: 'reference',
  }),
  route('post', '/reference/{kind}/{id}/verify', {
    op: 'm5VerifyReferenceVersion',
    summary: 'Vérifier une version (2e personne ≠ auteur ; REQ-M5-028)',
    access: 'm5.reference.verify',
    params: s.m5ReferenceVersionParamsSchema,
    body: s.m5ReferenceVerifyBodySchema,
    ok: s.m5ReferenceVersionSchema,
    events: ['homologation.reference.activated'],
    tag: 'reference',
  }),
  // ───────── Veille concurrentielle ─────────
  route('get', '/watch/products', {
    op: 'm5ListWatchedProducts',
    summary: 'Observations BDPP, AC, GSUR, pénuries, rappels par molécule',
    access: 'm5.watch.read',
    query: s.m5WatchProductsQuerySchema,
    ok: pageSchema(s.m5ExternalProductSchema),
    tag: 'watch',
  }),
  route('get', '/watchlist', {
    op: 'm5ListWatchlist',
    summary: 'Liste de veille',
    access: 'm5.watch.read',
    ok: pageSchema(s.m5WatchlistEntrySchema),
    tag: 'watch',
  }),
  route('post', '/watchlist', {
    op: 'm5CreateWatchlistEntry',
    summary: 'Ajouter une entrée de veille',
    access: 'm5.watchlist.manage',
    body: s.m5WatchlistEntryBodySchema,
    ok: s.m5WatchlistEntrySchema,
    status: 201,
    tag: 'watch',
  }),
  route('patch', '/watchlist/{id}', {
    op: 'm5PatchWatchlistEntry',
    summary: 'Modifier une entrée de veille',
    access: 'm5.watchlist.manage',
    params: id,
    body: s.m5WatchlistPatchBodySchema,
    ok: s.m5WatchlistEntrySchema,
    tag: 'watch',
  }),
  route('get', '/alerts', {
    op: 'm5ListAlerts',
    summary: 'Alertes',
    access: 'm5.watch.read',
    query: s.m5AlertListQuerySchema,
    ok: pageSchema(s.m5AlertSchema),
    tag: 'watch',
  }),
  route('post', '/alerts/{id}/triage', {
    op: 'm5TriageAlert',
    summary: 'Trier une alerte (motif si écartée ; tâche facultative)',
    access: 'm5.alert.triage',
    params: id,
    body: s.m5AlertTriageBodySchema,
    ok: s.m5AlertSchema,
    events: ['regwatch.alert.triaged'],
    tag: 'watch',
  }),
  // ───────── Veille réglementaire ─────────
  route('get', '/regulatory-items', {
    op: 'm5ListRegulatoryItems',
    summary: 'Changements réglementaires triés par score',
    access: 'm5.watch.read',
    query: s.m5RegItemListQuerySchema,
    ok: pageSchema(s.m5RegulatoryItemSchema),
    tag: 'regchange',
  }),
  route('post', '/regulatory-items/{id}/{action}', {
    op: 'm5ActOnRegulatoryItem',
    summary: 'Classer, évaluer, planifier ou clore un changement réglementaire',
    access: 'm5.regchange.assess',
    params: s.m5RegItemActionParamsSchema,
    body: s.m5RegItemActionBodySchema,
    ok: s.m5RegulatoryItemSchema,
    events: [
      'regwatch.regchange.screened',
      'regwatch.regchange.assessed',
      'regwatch.regchange.closed',
    ],
    tag: 'regchange',
  }),
  // ───────── Sources et connecteurs ─────────
  route('get', '/sources', {
    op: 'm5ListSources',
    summary: 'Santé des connecteurs',
    access: 'm5.watch.read',
    ok: pageSchema(s.m5SourceSchema),
    tag: 'sources',
  }),
  route('get', '/sources/{code}/runs', {
    op: 'm5ListSourceRuns',
    summary: 'Exécutions d’une source',
    access: 'm5.watch.read',
    params: s.m5SourceParamsSchema,
    ok: pageSchema(s.m5IngestionRunSchema),
    tag: 'sources',
  }),
  route('post', '/sources/{code}/run', {
    op: 'm5RunSource',
    summary: 'Lancer une ingestion',
    access: 'm5.source.run',
    params: s.m5SourceParamsSchema,
    body: s.m5SourceRunBodySchema,
    ok: s.m5RunStartedSchema,
    status: 202,
    events: ['regwatch.ingestion.started'],
    tag: 'sources',
  }),
  route('post', '/sources/{code}/upload', {
    op: 'm5UploadSourceFile',
    summary: 'Import manuel d’un fichier source (mode dégradé)',
    access: 'm5.source.upload',
    params: s.m5SourceParamsSchema,
    body: s.m5SourceUploadBodySchema,
    ok: s.m5RunStartedSchema,
    status: 201,
    events: ['regwatch.ingestion.completed'],
    tag: 'sources',
  }),
  route('patch', '/sources/{code}', {
    op: 'm5PatchSource',
    summary: 'Configurer une source (changement de configuration via M0)',
    access: 'm5.source.manage',
    params: s.m5SourceParamsSchema,
    body: s.m5SourcePatchBodySchema,
    ok: s.m5SourceSchema,
    tag: 'sources',
  }),
  // ───────── Registre des recherches ─────────
  route('get', '/searches', {
    op: 'm5ListSearches',
    summary: 'Registre des recherches',
    access: 'm5.watch.read',
    query: s.m5SearchListQuerySchema,
    ok: pageSchema(s.m5SearchSchema),
    tag: 'searches',
  }),
  route('get', '/searches/{id}', {
    op: 'm5GetSearch',
    summary: 'Détail d’une recherche et preuves',
    access: 'm5.watch.read',
    params: id,
    ok: s.m5SearchSchema,
    tag: 'searches',
  }),
  route('post', '/searches', {
    op: 'm5RecordSearch',
    summary: 'Enregistrer une recherche manuelle (SearchRecord + détail)',
    access: 'm5.search.record',
    body: s.m5SearchCreateBodySchema,
    ok: s.m5SearchSchema,
    status: 201,
    events: ['regwatch.search.recorded'],
    tag: 'searches',
  }),
  route('post', '/searches/{id}/link', {
    op: 'm5LinkSearch',
    summary: 'Lier une recherche à une entité',
    access: 'm5.search.record',
    params: id,
    body: s.m5SearchLinkBodySchema,
    tag: 'searches',
  }),
  // ───────── Questions aux autorités ─────────
  route('get', '/authority-questions', {
    op: 'm5ListAuthorityQuestions',
    summary: 'Questions aux autorités',
    access: 'm5.authorization.read',
    ok: pageSchema(s.m5AuthorityQuestionSchema),
    tag: 'questions',
  }),
  route('get', '/authority-questions/{id}', {
    op: 'm5GetAuthorityQuestion',
    summary: 'Question à une autorité',
    access: 'm5.authorization.read',
    params: id,
    ok: s.m5AuthorityQuestionSchema,
    tag: 'questions',
  }),
  route('post', '/authority-questions', {
    op: 'm5CreateAuthorityQuestion',
    summary: 'Créer une question',
    access: 'm5.question.manage',
    body: s.m5AuthorityQuestionBodySchema,
    ok: s.m5AuthorityQuestionSchema,
    status: 201,
    tag: 'questions',
  }),
  route('patch', '/authority-questions/{id}', {
    op: 'm5PatchAuthorityQuestion',
    summary: 'Mettre à jour une question (réponse écrite jointe)',
    access: 'm5.question.manage',
    params: id,
    body: s.m5AuthorityQuestionPatchBodySchema,
    ok: s.m5AuthorityQuestionSchema,
    events: ['homologation.authority_question.answered'],
    tag: 'questions',
  }),
  // ───────── Import antérieur, VAN, indicateurs, rapport, exports ─────────
  route('post', '/imports/legacy', {
    op: 'm5ImportLegacy',
    summary: 'Importer la documentation antérieure (§5.4)',
    access: 'm5.legacy_import.run',
    body: s.m5LegacyImportBodySchema,
    ok: s.m5LegacyImportReportSchema,
    events: ['regwatch.legacy_import.completed'],
    tag: 'imports',
  }),
  route('post', '/npv/recalculate', {
    op: 'm5RecalculateNpv',
    summary: 'Recalculer la VAN',
    access: 'm5.npv.recalculate',
    body: s.m5NpvRecalculateBodySchema,
    ok: s.m5NpvRunSchema,
    status: 201,
    events: ['homologation.npv.recalculated'],
    tag: 'npv',
  }),
  route('get', '/npv/runs', {
    op: 'm5ListNpvRuns',
    summary: 'Exécutions de la VAN',
    access: 'm5.npv.read',
    ok: pageSchema(s.m5NpvRunSchema),
    tag: 'npv',
  }),
  route('get', '/npv/runs/{id}', {
    op: 'm5GetNpvRun',
    summary: 'Exécution de la VAN et écarts',
    access: 'm5.npv.read',
    params: id,
    ok: s.m5NpvRunSchema,
    tag: 'npv',
  }),
  route('get', '/kpis', {
    op: 'm5GetKpis',
    summary: 'Indicateurs (séries financières : m5.deal.financials)',
    access: 'm5.dashboard.read',
    query: s.m5KpiQuerySchema,
    ok: s.m5KpiResponseSchema,
    tag: 'kpis',
  }),
  route('post', '/reports/monthly', {
    op: 'm5DraftMonthlyReport',
    summary: 'Rédiger le rapport mensuel',
    access: 'm5.report.author',
    body: s.m5MonthlyReportCreateBodySchema,
    ok: s.m5MonthlyReportSchema,
    status: 201,
    events: ['homologation.report.drafted'],
    tag: 'reports',
  }),
  route('post', '/reports/monthly/{id}/submit', {
    op: 'm5SubmitMonthlyReport',
    summary: 'Soumettre le rapport mensuel en revue (signature `authored`)',
    access: 'm5.report.author',
    params: id,
    body: s.m5MonthlyReportActionBodySchema,
    ok: s.m5MonthlyReportSchema,
    tag: 'reports',
  }),
  route('post', '/reports/monthly/{id}/sign', {
    op: 'm5SignMonthlyReport',
    summary: 'Signer le rapport mensuel (`approved` ; `reviewed` de qa : m5.report.review)',
    access: 'm5.report.approve',
    params: id,
    body: s.m5MonthlyReportActionBodySchema,
    ok: s.m5MonthlyReportSchema,
    events: ['homologation.report.approved'],
    tag: 'reports',
  }),
  route('post', '/reports/monthly/{id}/distribute', {
    op: 'm5DistributeMonthlyReport',
    summary: 'Diffuser le rapport mensuel approuvé (lien sans PII)',
    access: 'm5.report.author',
    params: id,
    body: s.m5MonthlyReportActionBodySchema,
    ok: s.m5MonthlyReportSchema,
    events: ['homologation.report.distributed'],
    tag: 'reports',
  }),
  route('get', '/exports/registration.csv', {
    op: 'm5ExportRegistrationCsv',
    summary: 'Export CSV des homologations (mention LGO ; audit `export`)',
    access: 'm5.export.generate',
    query: s.m5ExportQuerySchema,
    okContentType: 'text/csv',
    tag: 'exports',
  }),
  route('get', '/exports/watch.csv', {
    op: 'm5ExportWatchCsv',
    summary: 'Export CSV de la veille (mention LGO ; audit `export`)',
    access: 'm5.export.generate',
    query: s.m5ExportQuerySchema,
    okContentType: 'text/csv',
    tag: 'exports',
  }),
];
