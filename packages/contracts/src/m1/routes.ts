/**
 * Catalogue des endpoints REST de M1 (`/api/v1/m1/...`, `M1_cas_individuels.md` §7) : méthode,
 * chemin, permission, schémas d'entrée et de sortie, événements publiés. Sert à la génération
 * OpenAPI, aux gardes de l'API et aux gestionnaires MSW.
 *
 * Aucune PII dans les URL ni dans les chaînes de requête. Les fichiers sont téléversés par
 * `POST /api/v1/m0/files` et désignés par leur identifiant.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { pageSchema, uuidSchema } from '../common.js';
import type { ApiResponseDef, ApiRouteDef, HttpMethod } from '../api/route.js';
import type { M1PermissionCode } from './permissions.js';
import type { IcsrEventName } from '../events/m1/index.js';
import * as c from './case.js';
import * as i from './intake.js';
import * as r from './reporting.js';
import * as w from './workflow.js';
import * as ws from './workspace.js';

const BASE = '/api/v1/m1';

interface RouteSpec {
  op: string;
  summary: string;
  access: M1PermissionCode;
  params?: z.AnyZodObject;
  query?: z.AnyZodObject;
  body?: z.ZodTypeAny;
  ok?: z.ZodTypeAny;
  status?: number;
  okDescription?: string;
  okContentType?: string;
  events?: IcsrEventName[];
  tag: string;
}

function route(method: HttpMethod, path: string, spec: RouteSpec): ApiRouteDef {
  const responses: ApiResponseDef[] = [
    {
      status: spec.status ?? (spec.ok || spec.okContentType ? 200 : 204),
      description: spec.okDescription ?? 'Succès',
      ...(spec.ok ? { schema: spec.ok } : {}),
      ...(spec.okContentType ? { contentType: spec.okContentType } : {}),
    },
  ];
  const request: ApiRouteDef['request'] = {};
  if (spec.params) request.params = spec.params;
  if (spec.query) request.query = spec.query;
  if (spec.body) request.body = spec.body;
  return {
    module: 'm1',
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

const id = c.caseIdParamsSchema;
const version = c.caseVersionParamsSchema;

/** Endpoints REST de M1. */
export const M1_ROUTES: readonly ApiRouteDef[] = [
  // ───────── Réception ─────────
  route('post', '/intakes', {
    op: 'm1CreateIntake',
    summary: 'Déclarer un effet indésirable (formulaire interne, tout employé)',
    access: 'm1.intake.submit',
    body: i.intakeCreateDtoSchema,
    ok: i.intakeCreatedSchema,
    status: 201,
    events: ['icsr.intake.received'],
    tag: 'intakes',
  }),
  route('post', '/intakes/import/e2b', {
    op: 'm1ImportE2bIntakes',
    summary: 'Importer un fichier E2B (R2/R3) d’un partenaire',
    access: 'm1.intake.import',
    body: i.intakeImportE2bBodySchema,
    ok: i.intakeImportReportSchema,
    status: 201,
    events: ['icsr.intake.received'],
    tag: 'intakes',
  }),
  route('post', '/intakes/import/cioms', {
    op: 'm1ImportCiomsIntake',
    summary: 'Importer un formulaire CIOMS I (PDF + champs saisis)',
    access: 'm1.intake.import',
    body: i.intakeImportCiomsBodySchema,
    ok: i.intakeCreatedSchema,
    status: 201,
    events: ['icsr.intake.received'],
    tag: 'intakes',
  }),
  route('post', '/intakes/internal-form', {
    op: 'm1SubmitInternalForm',
    summary: 'Déclarer un effet indésirable (formulaire interne, tout employé, §9.1)',
    access: 'm1.intake.submit',
    body: i.internalAeFormSchema,
    ok: i.intakeCreatedSchema,
    status: 201,
    tag: 'intakes',
  }),
  route('get', '/intakes', {
    op: 'm1ListIntakes',
    summary: 'Boîte de réception PV (PII masquée)',
    access: 'm1.intake.read',
    query: i.intakeListQuerySchema,
    ok: pageSchema(i.intakeViewSchema),
    tag: 'intakes',
  }),
  route('post', '/intakes/{id}/validity', {
    op: 'm1CheckIntakeValidity',
    summary: 'Contrôler les 4 critères minimaux et calculer le jour 0',
    access: 'm1.intake.validate',
    params: id,
    body: i.intakeValidityBodySchema,
    ok: i.intakeViewSchema,
    events: ['icsr.intake.validated', 'icsr.case.special_situation_flagged'],
    tag: 'intakes',
  }),
  route('post', '/intakes/{id}/duplicate-check', {
    op: 'm1CheckIntakeDuplicates',
    summary: 'Détecter les doublons avant la création du cas',
    access: 'm1.intake.validate',
    params: id,
    ok: i.duplicateCheckResultSchema,
    tag: 'intakes',
  }),
  route('post', '/intakes/{id}/link', {
    op: 'm1LinkIntake',
    summary: 'Rattacher une réception : nouveau cas, suivi ou doublon',
    access: 'm1.intake.validate',
    params: id,
    body: i.intakeLinkBodySchema,
    ok: i.intakeLinkResultSchema,
    events: ['icsr.case.created', 'icsr.case.followup_received'],
    tag: 'intakes',
  }),
  route('post', '/intakes/{id}/out-of-scope', {
    op: 'm1ExcludeIntake',
    summary: 'Exclure une réception (hors produit Biomed, REQ-M1-011)',
    access: 'm1.intake.exclude',
    params: id,
    body: i.intakeOutOfScopeBodySchema,
    ok: i.intakeViewSchema,
    events: ['icsr.intake.excluded'],
    tag: 'intakes',
  }),
  // ───────── Littérature (DC-M3-01, DC-M3-02) ─────────
  route('post', '/cases/from-literature', {
    op: 'm1CreateCaseFromLiterature',
    summary: 'Créer un cas depuis la littérature (compte de service M3, idempotent)',
    access: 'm1.case.create_from_literature',
    body: i.literatureCaseCreateBodySchema,
    ok: i.literatureCaseCreateResultSchema,
    status: 201,
    events: ['icsr.intake.received', 'icsr.intake.validated', 'icsr.case.created'],
    tag: 'literature',
  }),
  route('get', '/cases/search', {
    op: 'm1SearchLiteratureCases',
    summary: 'Rechercher des cas par PMID ou DOI (sans PII)',
    access: 'm1.literature_case.search',
    query: i.literatureCaseSearchQuerySchema,
    ok: i.literatureCaseSearchResultSchema,
    tag: 'literature',
  }),
  // ───────── Cas et versions ─────────
  route('get', '/cases', {
    op: 'm1ListCases',
    summary: 'Lister les cas (statut, produit, DIN, gravité, échéance, partenaire)',
    access: 'm1.case.read',
    query: c.caseListQuerySchema,
    ok: ws.caseListResultSchema,
    tag: 'cases',
  }),
  route('get', '/cases/{id}', {
    op: 'm1GetCase',
    summary: 'Cas complet (PII masquée sauf démasquage motivé et audité)',
    access: 'm1.case.read',
    params: id,
    query: c.caseGetQuerySchema,
    ok: ws.caseWorkspaceSchema,
    tag: 'cases',
  }),
  route('patch', '/cases/{id}/versions/{v}', {
    op: 'm1PatchCaseVersion',
    summary: 'Modifier les sections C à H d’une version brouillon',
    access: 'm1.case.edit',
    params: version,
    body: c.caseVersionPatchBodySchema,
    ok: c.caseVersionPatchResultSchema,
    events: ['icsr.case.updated'],
    tag: 'cases',
  }),
  route('post', '/cases/{id}/versions', {
    op: 'm1CreateCaseVersion',
    summary: 'Créer une version de suivi ou d’amendement (copie de la précédente)',
    access: 'm1.case.edit',
    params: id,
    body: c.caseVersionCreateBodySchema,
    ok: c.caseVersionViewSchema,
    status: 201,
    events: ['icsr.case.version_created', 'icsr.case.followup_received'],
    tag: 'cases',
  }),
  route('post', '/cases/{id}/versions/{v}/transition', {
    op: 'm1TransitionCase',
    summary: 'Transition d’état du cas (§3.3)',
    access: 'm1.case.transition',
    params: version,
    body: c.caseTransitionBodySchema,
    ok: c.caseTransitionResultSchema,
    events: ['icsr.case.status_changed'],
    tag: 'cases',
  }),
  route('post', '/cases/{id}/versions/{v}/triage', {
    op: 'm1TriageCase',
    summary: 'Confirmer gravité, caractère prévu, pays et situations ; décisions de déclarabilité',
    access: 'm1.assessment.confirm',
    params: version,
    body: c.caseTriageBodySchema,
    ok: c.caseTriageResultSchema,
    events: [
      'icsr.case.triaged',
      'icsr.case.special_situation_flagged',
      'icsr.case.quality_issue_flagged',
    ],
    tag: 'cases',
  }),
  route('put', '/cases/{id}/versions/{v}/causality', {
    op: 'm1PutCausality',
    summary: 'Enregistrer la matrice de causalité produit × réaction',
    access: 'm1.assessment.confirm',
    params: version,
    body: c.causalityAssessBodySchema,
    tag: 'cases',
  }),
  route('post', '/cases/{id}/versions/{v}/narrative/draft', {
    op: 'm1DraftNarrative',
    summary: 'Générer un brouillon de récit depuis les champs structurés (à relire)',
    access: 'm1.case.edit',
    params: version,
    ok: c.narrativeDraftSchema,
    tag: 'cases',
  }),
  route('post', '/cases/{id}/versions/{v}/sign-challenge', {
    op: 'm1CreateCaseSignChallenge',
    summary:
      'Créer le défi de revue ou d’approbation (instantané canonique calculé par M1 ; `approved` exige `m1.case.approve`)',
    access: 'm1.case.review_sign',
    params: version,
    body: c.caseSignChallengeBodySchema,
    ok: w.m1SignChallengeResultSchema,
    status: 201,
    tag: 'signatures',
  }),
  route('post', '/cases/{id}/versions/{v}/sign', {
    op: 'm1SignCaseVersion',
    summary:
      'Signer la revue (`reviewed`) ou l’approbation (`approved` : exige aussi `m1.case.approve` ; verrouillage)',
    access: 'm1.case.review_sign',
    params: version,
    body: c.caseSignBodySchema,
    ok: c.caseSignResultSchema,
    events: ['icsr.case.version_locked', 'icsr.case.status_changed'],
    tag: 'signatures',
  }),
  route('post', '/cases/{id}/nullify/sign-challenge', {
    op: 'm1CreateNullifySignChallenge',
    summary: 'Créer le défi de signature d’une annulation',
    access: 'm1.case.nullify',
    params: id,
    body: w.nullifySignChallengeBodySchema,
    ok: w.m1SignChallengeResultSchema,
    status: 201,
    tag: 'signatures',
  }),
  route('post', '/cases/{id}/nullify', {
    op: 'm1NullifyCase',
    summary: 'Annuler un cas (doublon ou erroné), signé par pv_head',
    access: 'm1.case.nullify',
    params: id,
    body: c.caseNullifyBodySchema,
    ok: c.caseNullifyResultSchema,
    status: 201,
    events: ['icsr.case.nullification_requested'],
    tag: 'cases',
  }),
  // ───────── Messages E2B ─────────
  route('post', '/cases/{id}/versions/{v}/messages', {
    op: 'm1GenerateMessage',
    summary: 'Générer et valider le message E2B (XSD, ICH, Santé Canada)',
    access: 'm1.message.generate',
    params: version,
    body: w.messageGenerateBodySchema,
    ok: w.messageViewSchema,
    status: 201,
    events: ['icsr.message.generated', 'icsr.message.validated', 'icsr.message.validation_failed'],
    tag: 'messages',
  }),
  route('get', '/messages', {
    op: 'm1ListMessages',
    summary: 'Messages E2B et accusés (suivi des ACK, §9.8)',
    access: 'm1.message.read',
    query: ws.messageListQuerySchema,
    ok: ws.messageListResultSchema,
    tag: 'messages',
  }),
  route('get', '/messages/{id}', {
    op: 'm1GetMessage',
    summary: 'Métadonnées d’un message et rapport de validation',
    access: 'm1.message.read',
    params: id,
    ok: w.messageViewSchema,
    tag: 'messages',
  }),
  route('get', '/messages/{id}/xml', {
    op: 'm1DownloadMessageXml',
    summary: 'Télécharger le XML (téléchargement audité)',
    access: 'm1.message.read',
    params: id,
    okContentType: 'application/xml',
    tag: 'messages',
  }),
  route('post', '/messages/{id}/sign-challenge', {
    op: 'm1CreateSubmitSignChallenge',
    summary: 'Créer le défi de la signature `submitted` (instantané du message)',
    access: 'm1.message.submit',
    params: id,
    ok: w.m1SignChallengeResultSchema,
    status: 201,
    tag: 'signatures',
  }),
  route('post', '/messages/{id}/submit', {
    op: 'm1SubmitMessage',
    summary: 'Signer `submitted` et demander la transmission à M6 (POST /api/v1/m6/submissions)',
    access: 'm1.message.submit',
    params: id,
    body: w.messageSubmitBodySchema,
    ok: w.messageSubmitResultSchema,
    events: ['icsr.message.submission_requested'],
    tag: 'messages',
  }),
  // ───────── Suivis ─────────
  route('post', '/cases/{id}/follow-ups', {
    op: 'm1CreateFollowUp',
    summary: 'Demander un suivi au déclarant (lettre générée)',
    access: 'm1.followup.manage',
    params: id,
    body: w.followUpCreateBodySchema,
    ok: w.followUpViewSchema,
    status: 201,
    events: ['icsr.followup.requested'],
    tag: 'follow-ups',
  }),
  route('patch', '/follow-ups/{id}', {
    op: 'm1UpdateFollowUp',
    summary: 'Enregistrer une réponse, l’absence de réponse ou l’arrêt motivé',
    access: 'm1.followup.manage',
    params: id,
    body: w.followUpUpdateBodySchema,
    ok: w.followUpViewSchema,
    events: ['icsr.followup.closed'],
    tag: 'follow-ups',
  }),
  // ───────── Doublons ─────────
  route('get', '/duplicates', {
    op: 'm1ListDuplicates',
    summary: 'Candidats doublons (score et règles, PII masquée)',
    access: 'm1.case.read',
    query: w.duplicateListQuerySchema,
    ok: pageSchema(w.duplicateCandidateViewSchema),
    tag: 'duplicates',
  }),
  route('post', '/duplicates/{id}/decision', {
    op: 'm1DecideDuplicate',
    summary: 'Décider d’un doublon (deux personnes pour une fusion)',
    access: 'm1.duplicate.decide',
    params: id,
    body: w.duplicateDecisionBodySchema,
    ok: w.duplicateCandidateViewSchema,
    events: ['icsr.case.duplicate_confirmed'],
    tag: 'duplicates',
  }),
  // ───────── RSI ─────────
  route('get', '/rsi', {
    op: 'm1ListRsi',
    summary: 'Monographies (RSI) par produit et date d’effet',
    access: 'm1.rsi.read',
    query: w.rsiListQuerySchema,
    ok: pageSchema(w.rsiViewSchema),
    tag: 'rsi',
  }),
  route('post', '/rsi', {
    op: 'm1CreateRsi',
    summary: 'Enregistrer une RSI (monographie versionnée)',
    access: 'm1.rsi.manage',
    body: w.rsiCreateBodySchema,
    ok: w.rsiViewSchema,
    status: 201,
    tag: 'rsi',
  }),
  route('put', '/rsi/{id}/terms', {
    op: 'm1PutRsiTerms',
    summary: 'Remplacer les PT listés d’une RSI non approuvée',
    access: 'm1.rsi.manage',
    params: id,
    body: w.rsiTermsPutBodySchema,
    ok: w.rsiViewSchema,
    tag: 'rsi',
  }),
  route('post', '/rsi/{id}/sign-challenge', {
    op: 'm1CreateRsiSignChallenge',
    summary: 'Créer le défi de signature de l’approbation d’une RSI',
    access: 'm1.rsi.manage',
    params: id,
    ok: w.m1SignChallengeResultSchema,
    status: 201,
    tag: 'signatures',
  }),
  route('post', '/rsi/{id}/activate', {
    op: 'm1ActivateRsi',
    summary: 'Approuver et activer une RSI (signature `approved`)',
    access: 'm1.rsi.manage',
    params: id,
    body: w.rsiActivateBodySchema,
    ok: w.rsiViewSchema,
    events: ['icsr.rsi.activated'],
    tag: 'rsi',
  }),
  // ───────── MedDRA ─────────
  route('get', '/meddra/search', {
    op: 'm1SearchMeddra',
    summary: 'Rechercher des LLT (FR/EN) dans une version MedDRA',
    access: 'm1.meddra.read',
    query: w.meddraSearchQuerySchema,
    ok: z.array(w.meddraSearchHitSchema),
    tag: 'meddra',
  }),
  route('post', '/meddra/versions', {
    op: 'm1LoadMeddraVersion',
    summary: 'Charger une version MedDRA (fichiers MSSO téléversés)',
    access: 'm1.meddra.load',
    body: w.meddraVersionLoadBodySchema,
    ok: w.meddraVersionViewSchema,
    status: 201,
    tag: 'meddra',
  }),
  route('post', '/meddra/versions/{version}/sign-challenge', {
    op: 'm1CreateMeddraSignChallenge',
    summary: 'Créer le défi de signature de l’activation d’une version MedDRA',
    access: 'm1.meddra.activate',
    params: w.meddraVersionParamsSchema,
    ok: w.m1SignChallengeResultSchema,
    status: 201,
    tag: 'signatures',
  }),
  route('post', '/meddra/versions/{version}/activate', {
    op: 'm1ActivateMeddraVersion',
    summary: 'Activer une version MedDRA (signée par pv_head) ; rapport d’impact',
    access: 'm1.meddra.activate',
    params: w.meddraVersionParamsSchema,
    body: w.meddraActivateBodySchema,
    ok: w.meddraActivationResultSchema,
    events: ['icsr.meddra_version.activated'],
    tag: 'meddra',
  }),
  // ───────── Partenaires ─────────
  route('get', '/partners/{id}/sdea-terms', {
    op: 'm1GetSdeaTerms',
    summary: 'Conditions d’échange de l’entente de PV',
    access: 'm1.sdea_terms.read',
    params: w.partnerParamsSchema,
    ok: w.sdeaTermsViewSchema,
    tag: 'partners',
  }),
  route('post', '/partners/{id}/sdea-terms/sign-challenge', {
    op: 'm1CreateSdeaSignChallenge',
    summary: 'Créer le défi de signature des conditions d’une entente de PV',
    access: 'm1.sdea_terms.manage',
    params: w.partnerParamsSchema,
    body: w.sdeaTermsSignChallengeBodySchema,
    ok: w.m1SignChallengeResultSchema,
    status: 201,
    tag: 'signatures',
  }),
  route('put', '/partners/{id}/sdea-terms', {
    op: 'm1PutSdeaTerms',
    summary: 'Paramétrer l’entente de PV (signée par pv_head)',
    access: 'm1.sdea_terms.manage',
    params: w.partnerParamsSchema,
    body: w.sdeaTermsPutBodySchema,
    ok: w.sdeaTermsViewSchema,
    tag: 'partners',
  }),
  route('post', '/cases/{id}/exchanges', {
    op: 'm1CreatePartnerExchange',
    summary: 'Échanger un cas avec un concédant (E2B ou CIOMS)',
    access: 'm1.partner_exchange.create',
    params: id,
    body: w.partnerExchangeCreateBodySchema,
    ok: w.partnerExchangeViewSchema,
    status: 201,
    events: ['icsr.partner_exchange.sent'],
    tag: 'partners',
  }),
  route('post', '/partners/{id}/reconciliations', {
    op: 'm1ReconcilePartner',
    summary: 'Réconcilier avec la liste du partenaire (CSV téléversé)',
    access: 'm1.reconciliation.run',
    params: w.partnerParamsSchema,
    body: w.reconciliationCreateBodySchema,
    ok: w.reconciliationResultSchema,
    status: 201,
    events: ['icsr.reconciliation.completed'],
    tag: 'partners',
  }),
  // ───────── Exports, tableaux de bord, agrégats ─────────
  route('get', '/cases/{id}/exports/cioms', {
    op: 'm1ExportCioms',
    summary: 'Exporter le CIOMS I (PDF/A ou DOCX, FR/EN ; export audité)',
    access: 'm1.export.generate',
    params: id,
    query: r.ciomsExportQuerySchema,
    ok: r.exportResultSchema,
    tag: 'exports',
  }),
  route('get', '/exports/line-listing', {
    op: 'm1ExportLineListing',
    summary: 'Exporter une liste linéaire (CSV ou PDF/A ; export audité)',
    access: 'm1.export.generate',
    query: r.lineListingQuerySchema,
    ok: r.exportResultSchema,
    tag: 'exports',
  }),
  route('get', '/dashboards/compliance', {
    op: 'm1GetComplianceDashboard',
    summary: 'Indicateurs de conformité (REQ-M1-035)',
    access: 'm1.dashboard.read',
    query: r.complianceDashboardQuerySchema,
    ok: r.complianceDashboardSchema,
    tag: 'dashboards',
  }),
  route('get', '/metrics/annual-summary', {
    op: 'm1GetAnnualSummaryMetrics',
    summary: 'Aperçu des métriques du sommaire annuel (12 mois)',
    access: 'm1.metrics.read',
    query: r.annualSummaryQuerySchema,
    ok: r.annualSummarySchema,
    tag: 'metrics',
  }),
  route('get', '/aggregate/cases', {
    op: 'm1GetAggregateCases',
    summary: 'Cas agrégés sans PII, reproductibles à `asOf` (DC-M2-03 ; M2, M8)',
    access: 'm1.aggregate.read',
    query: r.aggregateCasesQuerySchema,
    ok: r.aggregateCasesResponseSchema,
    tag: 'aggregate',
  }),
  route('get', '/config/flags', {
    op: 'm1GetConfigFlags',
    summary: 'Indicateurs de configuration de M1 (modification par M0, INT-15)',
    access: 'm1.config.read',
    ok: r.m1FlagsResponseSchema,
    tag: 'config',
  }),
];

/** Paramètre d'identifiant générique (réexport pour les gestionnaires MSW). */
export const m1IdParamsSchema = z.object({ id: uuidSchema });
