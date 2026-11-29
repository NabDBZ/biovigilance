/**
 * Catalogue des endpoints REST de M3 (`/api/v1/m3/...`, `M3_veille_bibliographique.md` §7).
 * Les lignes `GET/PUT` et `GET/POST` du §7 donnent deux routes. Les fichiers (imports, textes
 * intégraux, preuves) sont téléversés par `POST /api/v1/m0/files` et désignés par leur
 * identifiant. Aucune PII dans les URL ni dans les chaînes de requête.
 *
 * @packageDocumentation
 */
import type { z } from 'zod';
import { pageSchema } from '../common.js';
import { signatureChallengeSchema } from '../esign.js';
import type { ApiResponseDef, ApiRouteDef, HttpMethod } from '../api/route.js';
import type { LiteratureEventName } from '../events/m3.js';
import type { M3PermissionCode } from './permissions.js';
import * as s from './schemas.js';

const BASE = '/api/v1/m3';

interface RouteSpec {
  op: string;
  summary: string;
  access: M3PermissionCode;
  params?: z.AnyZodObject;
  query?: z.AnyZodObject;
  body?: z.ZodTypeAny;
  ok?: z.ZodTypeAny;
  status?: number;
  okContentType?: string;
  events?: LiteratureEventName[];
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
    module: 'm3',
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

const id = s.m3IdParamsSchema;

/** Endpoints REST de M3 (§7). */
export const M3_ROUTES: readonly ApiRouteDef[] = [
  // ───────── Sources ─────────
  route('get', '/sources', {
    op: 'm3ListSources',
    summary: 'Sources bibliographiques',
    access: 'm3.source.read',
    ok: pageSchema(s.m3SourceSchema),
    tag: 'sources',
  }),
  route('get', '/sources/{id}', {
    op: 'm3GetSource',
    summary: 'Source bibliographique',
    access: 'm3.source.read',
    params: id,
    ok: s.m3SourceSchema,
    tag: 'sources',
  }),
  route('put', '/sources/{id}', {
    op: 'm3PutSource',
    summary: 'Paramétrer une source',
    access: 'm3.source.manage',
    params: id,
    body: s.m3SourceBodySchema,
    ok: s.m3SourceSchema,
    tag: 'sources',
  }),
  // ───────── Stratégies ─────────
  route('get', '/strategies', {
    op: 'm3ListStrategies',
    summary: 'Stratégies de recherche',
    access: 'm3.strategy.read',
    query: s.m3StrategyListQuerySchema,
    ok: pageSchema(s.m3StrategySchema),
    tag: 'strategies',
  }),
  route('post', '/strategies', {
    op: 'm3CreateStrategy',
    summary: 'Créer un brouillon de stratégie',
    access: 'm3.strategy.edit',
    body: s.m3StrategyCreateBodySchema,
    ok: s.m3StrategySchema,
    status: 201,
    tag: 'strategies',
  }),
  route('patch', '/strategies/{id}', {
    op: 'm3PatchStrategy',
    summary: 'Modifier un brouillon (fréquence > 14 j : justification)',
    access: 'm3.strategy.edit',
    params: id,
    body: s.m3StrategyPatchBodySchema,
    ok: s.m3StrategySchema,
    tag: 'strategies',
  }),
  route('put', '/strategies/{id}/terms', {
    op: 'm3PutStrategyTerms',
    summary: 'Remplacer les termes de la stratégie',
    access: 'm3.strategy.edit',
    params: id,
    body: s.m3TermSchema.array().max(500),
    ok: s.m3StrategySchema.shape.terms,
    tag: 'strategies',
  }),
  route('put', '/strategies/{id}/queries', {
    op: 'm3PutStrategyQueries',
    summary: 'Remplacer les requêtes par source',
    access: 'm3.strategy.edit',
    params: id,
    body: s.m3QueryBodySchema.array().max(50),
    ok: s.m3QuerySchema.array(),
    tag: 'strategies',
  }),
  route('post', '/strategies/{id}/preview-count', {
    op: 'm3PreviewStrategyCount',
    summary: 'Compter les résultats d’une fenêtre (ESearch, PubMed seulement)',
    access: 'm3.strategy.edit',
    params: id,
    body: s.m3PreviewCountBodySchema,
    ok: s.m3PreviewCountSchema,
    tag: 'strategies',
  }),
  route('get', '/strategies/{id}/diff/{otherId}', {
    op: 'm3DiffStrategies',
    summary: 'Différences entre deux versions',
    access: 'm3.strategy.read',
    params: s.m3DiffParamsSchema,
    ok: s.m3StrategyDiffSchema,
    tag: 'strategies',
  }),
  route('post', '/strategies/{id}/submit', {
    op: 'm3SubmitStrategy',
    summary: 'Soumettre en revue',
    access: 'm3.strategy.edit',
    params: id,
    ok: s.m3StrategySchema,
    tag: 'strategies',
  }),
  route('post', '/strategies/{id}/sign-challenge', {
    op: 'm3CreateStrategySignChallenge',
    summary: 'Défi de signature de l’approbation (serveur : instantané de la version)',
    access: 'm3.strategy.approve',
    params: id,
    ok: signatureChallengeSchema,
    tag: 'strategies',
  }),
  route('post', '/strategies/{id}/approve', {
    op: 'm3ApproveStrategy',
    summary: 'Approuver (e-sign `approved`, signataire ≠ auteur)',
    access: 'm3.strategy.approve',
    params: id,
    body: s.m3StrategyApproveBodySchema,
    ok: s.m3StrategySchema,
    events: ['literature.strategy.approved'],
    tag: 'strategies',
  }),
  route('post', '/strategies/{id}/review-no-change', {
    op: 'm3ReviewStrategyNoChange',
    summary: 'Revue « sans changement » signée',
    access: 'm3.strategy.approve',
    params: id,
    body: s.m3StrategyReviewNoChangeBodySchema,
    ok: s.m3StrategySchema,
    tag: 'strategies',
  }),
  // ───────── Exécutions et couverture ─────────
  route('get', '/runs', {
    op: 'm3ListRuns',
    summary: 'Exécutions',
    access: 'm3.run.read',
    query: s.m3RunListQuerySchema,
    ok: pageSchema(s.m3RunSchema),
    tag: 'runs',
  }),
  route('post', '/runs', {
    op: 'm3CreateRun',
    summary: 'Exécuter la fenêtre due',
    access: 'm3.run.execute',
    body: s.m3RunCreateBodySchema,
    ok: s.m3RunSchema,
    status: 201,
    tag: 'runs',
  }),
  route('get', '/runs/{id}', {
    op: 'm3GetRun',
    summary: 'Exécution',
    access: 'm3.run.read',
    params: id,
    ok: s.m3RunSchema,
    tag: 'runs',
  }),
  route('post', '/runs/{id}/retry', {
    op: 'm3RetryRun',
    summary: 'Relancer une exécution en échec',
    access: 'm3.run.execute',
    params: id,
    ok: s.m3RunSchema,
    tag: 'runs',
  }),
  route('post', '/runs/{id}/import', {
    op: 'm3ImportRun',
    summary: 'Importer le résultat d’une exécution manuelle (preuve, nombre affiché)',
    access: 'm3.run.import',
    params: id,
    body: s.m3RunImportBodySchema,
    ok: s.m3RunSchema,
    events: ['literature.run.completed'],
    tag: 'runs',
  }),
  route('get', '/coverage', {
    op: 'm3GetCoverage',
    summary: 'Couverture des fenêtres et écarts',
    access: 'm3.run.read',
    query: s.m3CoverageQuerySchema,
    ok: s.m3CoverageSchema,
    tag: 'runs',
  }),
  // ───────── Articles, tri, issues ─────────
  route('get', '/articles', {
    op: 'm3ListArticles',
    summary: 'Articles (recherche titre et résumé)',
    access: 'm3.article.read',
    query: s.m3ArticleListQuerySchema,
    ok: pageSchema(s.m3ArticleSchema),
    tag: 'articles',
  }),
  route('get', '/articles/{id}', {
    op: 'm3GetArticle',
    summary: 'Article, tris, issues et copies (contact de l’auteur masqué)',
    access: 'm3.article.read',
    params: id,
    ok: s.m3ArticleDetailSchema,
    tag: 'articles',
  }),
  route('post', '/articles/manual', {
    op: 'm3CreateManualArticle',
    summary: 'Saisir un article reçu hors exécution',
    access: 'm3.article.create',
    body: s.m3ManualArticleBodySchema,
    ok: s.m3ArticleSchema,
    status: 201,
    tag: 'articles',
  }),
  route('get', '/screening/queue', {
    op: 'm3GetScreeningQueue',
    summary: 'File de tri (L1 ou L2)',
    access: 'm3.screening.decide',
    query: s.m3ScreeningQueueQuerySchema,
    ok: pageSchema(s.m3ScreeningQueueItemSchema),
    tag: 'screening',
  }),
  route('post', '/screening', {
    op: 'm3CreateScreening',
    summary: 'Décision de tri',
    access: 'm3.screening.decide',
    body: s.m3ScreeningBodySchema,
    ok: s.m3ScreeningSchema,
    status: 201,
    events: ['literature.article.screened'],
    tag: 'screening',
  }),
  route('post', '/articles/{id}/outcomes', {
    op: 'm3ProposeOutcomes',
    summary: 'Proposer les issues (jour 0 calculé par le serveur)',
    access: 'm3.outcome.propose',
    params: id,
    body: s.m3OutcomesBodySchema,
    ok: s.m3OutcomeSchema.array(),
    status: 201,
    tag: 'screening',
  }),
  route('get', '/outcomes', {
    op: 'm3ListOutcomes',
    summary: 'Issues (filtre par substance et type)',
    access: 'm3.article.read',
    query: s.m3OutcomeListQuerySchema,
    ok: pageSchema(s.m3OutcomeSchema),
    tag: 'screening',
  }),
  route('post', '/outcomes/{id}/sign-challenge', {
    op: 'm3CreateOutcomeSignChallenge',
    summary: 'Défi de signature de la confirmation d’une issue',
    access: 'm3.outcome.confirm',
    params: id,
    ok: signatureChallengeSchema,
    tag: 'screening',
  }),
  route('post', '/outcomes/{id}/confirm', {
    op: 'm3ConfirmOutcome',
    summary: 'Confirmer une issue (PSQ, e-sign `reviewed`)',
    access: 'm3.outcome.confirm',
    params: id,
    body: s.m3OutcomeConfirmBodySchema,
    ok: s.m3OutcomeSchema,
    events: [
      'literature.case.identified',
      'literature.signal_candidate.raised',
      'literature.asr_finding.recorded',
    ],
    tag: 'screening',
  }),
  route('post', '/outcomes/{id}/handoff', {
    op: 'm3HandoffOutcome',
    summary: 'Transmettre le cas à M1 (`POST /api/v1/m1/cases/from-literature`)',
    access: 'm3.handoff.retry',
    params: id,
    ok: s.m3HandoffResultSchema,
    events: ['literature.case.handed_off'],
    tag: 'screening',
  }),
  // ───────── Textes intégraux et licences ─────────
  route('post', '/articles/{id}/copies', {
    op: 'm3CreateArticleCopy',
    summary: 'Enregistrer une copie de texte intégral (voie d’obtention obligatoire)',
    access: 'm3.copy.upload',
    params: id,
    body: s.m3ArticleCopyBodySchema,
    ok: s.m3ArticleCopySchema,
    status: 201,
    tag: 'copies',
  }),
  route('get', '/copies/{id}/view', {
    op: 'm3ViewArticleCopy',
    summary: 'Afficher une copie (PDF filigrané ; consultation auditée)',
    access: 'm3.copy.view',
    params: id,
    okContentType: 'application/pdf',
    tag: 'copies',
  }),
  route('post', '/copies/{id}/share-with-hc', {
    op: 'm3ShareArticleCopyWithHc',
    summary: 'Fournir une copie à Santé Canada (journalisé)',
    access: 'm3.copy.share_hc',
    params: id,
    body: s.m3ShareWithHcBodySchema,
    ok: s.m3ArticleCopySchema,
    tag: 'copies',
  }),
  route('get', '/licences', {
    op: 'm3ListLicences',
    summary: 'Registre des licences',
    access: 'm3.licence.read',
    ok: pageSchema(s.m3LicenceSchema),
    tag: 'copies',
  }),
  route('post', '/licences', {
    op: 'm3CreateLicence',
    summary: 'Enregistrer une licence',
    access: 'm3.licence.manage',
    body: s.m3LicenceBodySchema,
    ok: s.m3LicenceSchema,
    status: 201,
    tag: 'copies',
  }),
  // ───────── Sources locales et contrôle qualité ─────────
  route('get', '/local-sources', {
    op: 'm3ListLocalSources',
    summary: 'Sources locales à revoir (prochaine revue, retard)',
    access: 'm3.source.read',
    okContentType: 'application/json',
    tag: 'sources',
  }),
  route('post', '/local-sources/{id}/reviews', {
    op: 'm3CreateLocalSourceReview',
    summary: 'Revue d’un numéro de source locale (SearchRecord)',
    access: 'm3.local_source.review',
    params: id,
    body: s.m3LocalSourceReviewBodySchema,
    ok: s.m3LocalSourceReviewSchema,
    status: 201,
    events: ['literature.run.completed'],
    tag: 'qc',
  }),
  route('get', '/qc/samples', {
    op: 'm3GetQcSample',
    summary: 'Échantillon du contrôle qualité d’un mois',
    access: 'm3.qc.review',
    query: s.m3QcSampleQuerySchema,
    ok: s.m3QcSampleSchema,
    tag: 'qc',
  }),
  route('post', '/qc/samples', {
    op: 'm3RecordQcDecision',
    summary: 'Décision du second réviseur (≠ auteur de la décision L1)',
    access: 'm3.qc.review',
    body: s.m3QcDecisionBodySchema,
    ok: s.m3ScreeningSchema,
    tag: 'qc',
  }),
  // ───────── Restitution ─────────
  route('get', '/period-summary', {
    op: 'm3GetPeriodSummary',
    summary: 'Synthèse de la littérature d’une période (compte de service M2 ; sans PII, `asOf`)',
    access: 'm3.period_summary.read',
    query: s.m3PeriodSummaryQuerySchema,
    ok: s.m3PeriodSummarySchema,
    tag: 'restitution',
  }),
  route('get', '/dashboard', {
    op: 'm3GetDashboard',
    summary: 'Synthèse : files, échéances et alertes (§9)',
    access: 'm3.kpi.read',
    tag: 'restitution',
    okContentType: 'application/json',
  }),
  route('get', '/kpis', {
    op: 'm3GetKpis',
    summary: 'Indicateurs (§9)',
    access: 'm3.kpi.read',
    query: s.m3KpiQuerySchema,
    ok: s.m3KpiResponseSchema,
    tag: 'restitution',
  }),
  route('post', '/evidence-packages', {
    op: 'm3CreateEvidencePackage',
    summary: 'Paquet de preuves (ZIP PDF/A)',
    access: 'm3.evidence_package.generate',
    body: s.m3EvidencePackageBodySchema,
    ok: s.m3JobAcceptedSchema,
    status: 202,
    tag: 'restitution',
  }),
];
