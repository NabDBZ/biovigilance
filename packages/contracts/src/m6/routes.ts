/**
 * Catalogue des endpoints REST de M6 (`/api/v1/m6/...`, `M6_soumissions.md` §7) : méthode,
 * chemin, accès, schémas d'entrée et de sortie, erreurs typées, événements publiés. Sert à la
 * génération OpenAPI, aux gardes de l'API et aux simulacres MSW des modules amont.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { pageSchema } from '../common.js';
import type { ApiResponseDef, ApiRouteDef, HttpMethod } from '../api/route.js';
import { m6ErrorResponseSchema } from './errors.js';
import type { M6PermissionCode } from './permissions.js';
import * as s from './schemas.js';

const BASE = '/api/v1/m6';

/** Réponse d'erreur documentée (statut HTTP du code normalisé, `reason` typé). */
function err(status: number, description: string): ApiResponseDef {
  return { status, description, schema: m6ErrorResponseSchema };
}

/** Erreurs communes des écritures authentifiées. */
const WRITE_ERRORS: ApiResponseDef[] = [
  err(400, 'Entrée invalide (VALIDATION, REASON_REQUIRED)'),
  err(403, 'Permission ou module source refusé (FORBIDDEN)'),
  err(404, 'Ressource inconnue (NOT_FOUND)'),
  err(409, 'Conflit ou état invalide (CONFLICT, INVALID_STATE)'),
];
const READ_ERRORS: ApiResponseDef[] = [err(403, 'FORBIDDEN'), err(404, 'NOT_FOUND')];
const LOCK_ERROR = err(423, 'Paquet signé immuable (LOCKED)');
const REAUTH_ERROR = err(
  401,
  'Réauthentification exigée ou refusée (REAUTH_REQUIRED, REAUTH_FAILED)',
);

interface RouteSpec {
  op: string;
  summary: string;
  access: M6PermissionCode | 'public';
  params?: z.AnyZodObject;
  query?: z.AnyZodObject;
  body?: z.ZodTypeAny;
  bodyContentType?: string;
  ok?: z.ZodTypeAny;
  status?: number;
  okDescription?: string;
  okContentType?: string;
  extra?: ApiResponseDef[];
  errors?: ApiResponseDef[];
  events?: string[];
  tag: string;
}

function route(method: HttpMethod, path: string, spec: RouteSpec): ApiRouteDef {
  const all: ApiResponseDef[] = [
    {
      status: spec.status ?? (spec.ok || spec.okContentType ? 200 : 204),
      description: spec.okDescription ?? 'Succès',
      ...(spec.ok ? { schema: spec.ok } : {}),
      ...(spec.okContentType ? { contentType: spec.okContentType } : {}),
    },
    ...(spec.extra ?? []),
    ...(spec.errors ?? (method === 'get' ? READ_ERRORS : WRITE_ERRORS)),
  ];
  // Un statut par réponse : la dernière déclaration d'un statut d'erreur l'emporte.
  const responses = all.filter(
    (r, i) => r.status < 400 || !all.slice(i + 1).some((o) => o.status === r.status),
  );
  const request: ApiRouteDef['request'] = {};
  if (spec.params) request.params = spec.params;
  if (spec.query) request.query = spec.query;
  if (spec.body) request.body = spec.body;
  if (spec.bodyContentType) request.bodyContentType = spec.bodyContentType;
  return {
    module: 'm6',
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

const id = s.m6IdParamsSchema;

/** Endpoint de demande de soumission (INT-02), exporté seul pour les modules amont. */
export const M6_CREATE_SUBMISSION_ROUTE: ApiRouteDef = route('post', '/submissions', {
  op: 'm6CreateSubmission',
  summary:
    'Demander une soumission (compte de service du module amont ; idempotent sur sourceModule + sourceRef)',
  access: 'm6.submission.request',
  body: s.m6CreateSubmissionBodySchema,
  ok: s.m6CreateSubmissionResponseSchema,
  status: 201,
  okDescription:
    'Submission créée (mode de remise : paquet à télécharger tant que la barrière §11.1 tient)',
  extra: [
    {
      status: 200,
      description: 'Relecture idempotente : même sourceModule + sourceRef, même contenu',
      schema: s.m6CreateSubmissionResponseSchema,
    },
  ],
  errors: [
    err(400, 'Entrée invalide (VALIDATION : CHANNEL_NOT_ALLOWED, SUBMITTED_SIGNATURE_NOT_ALLOWED)'),
    err(403, 'SOURCE_MODULE_MISMATCH, DEADLINE_NOT_OWNED'),
    err(404, 'DOCUMENT_VERSION_NOT_FOUND, DEADLINE_NOT_FOUND, DOSSIER_NOT_FOUND'),
    err(
      409,
      'IDEMPOTENCY_CONFLICT, DOCUMENT_VERSION_NOT_SIGNED, DEADLINE_CLOSED, SUBMISSION_ALREADY_SIGNED',
    ),
  ],
  events: ['submission.request.received'],
  tag: 'submissions',
});

/** Endpoints REST de M6. */
export const M6_ROUTES: readonly ApiRouteDef[] = [
  // Profil et contacts
  route('get', '/company-profile', {
    op: 'm6GetCompanyProfile',
    summary: 'Profil de l’entreprise et contacts (coordonnées masquées selon le rôle)',
    access: 'm6.profile.read',
    ok: s.m6CompanyProfileViewSchema,
    tag: 'profile',
  }),
  route('put', '/company-profile', {
    op: 'm6UpdateCompanyProfile',
    summary: 'Modifier le profil (numéro de compagnie REP, dernier XML CO) avec raison',
    access: 'm6.profile.manage',
    body: s.m6UpdateCompanyProfileBodySchema,
    ok: s.m6CompanyProfileViewSchema,
    events: ['submission.company_profile.updated'],
    tag: 'profile',
  }),
  route('post', '/company-profile/contacts', {
    op: 'm6CreateContact',
    summary: 'Ajouter un contact réglementaire',
    access: 'm6.profile.manage',
    body: s.m6CreateContactBodySchema,
    ok: s.m6ContactViewSchema,
    status: 201,
    events: ['submission.contact.changed'],
    tag: 'profile',
  }),
  route('patch', '/company-profile/contacts/{id}', {
    op: 'm6UpdateContact',
    summary: 'Modifier un contact réglementaire',
    access: 'm6.profile.manage',
    params: id,
    body: s.m6UpdateContactBodySchema,
    ok: s.m6ContactViewSchema,
    events: ['submission.contact.changed'],
    tag: 'profile',
  }),
  route('delete', '/company-profile/contacts/{id}', {
    op: 'm6DeleteContact',
    summary: 'Supprimer logiquement un contact (raison obligatoire)',
    access: 'm6.profile.manage',
    params: id,
    body: s.m6ReasonBodySchema,
    events: ['submission.contact.changed'],
    tag: 'profile',
  }),

  // Dossiers
  route('get', '/dossiers', {
    op: 'm6ListDossiers',
    summary: 'Lister les dossiers',
    access: 'm6.profile.read',
    query: s.m6ListDossiersQuerySchema,
    ok: pageSchema(s.m6DossierViewSchema),
    tag: 'dossiers',
  }),
  route('post', '/dossiers', {
    op: 'm6CreateDossier',
    summary: 'Enregistrer un dossier (numéro attribué par Santé Canada)',
    access: 'm6.dossier.manage',
    body: s.m6CreateDossierBodySchema,
    ok: s.m6DossierViewSchema,
    status: 201,
    events: ['submission.dossier.created'],
    tag: 'dossiers',
  }),
  route('get', '/dossiers/{id}', {
    op: 'm6GetDossier',
    summary: 'Détail d’un dossier (séquences, transaction en vol)',
    access: 'm6.profile.read',
    params: id,
    ok: s.m6DossierViewSchema,
    tag: 'dossiers',
  }),
  route('post', '/dossier-id-requests', {
    op: 'm6CreateDossierIdRequest',
    summary: 'Demander un numéro de dossier (≤ 8 semaines avant le dépôt) : demande + tâche',
    access: 'm6.dossier.manage',
    body: s.m6CreateDossierIdRequestBodySchema,
    ok: s.m6CreateDossierIdRequestResponseSchema,
    status: 201,
    events: ['submission.dossier_id.requested'],
    tag: 'dossiers',
  }),

  // Soumissions
  M6_CREATE_SUBMISSION_ROUTE,
  route('get', '/submissions', {
    op: 'm6ListSubmissions',
    summary: 'Lister les soumissions (filtre sourceModule + sourceRef pour les modules amont)',
    access: 'm6.submission.read',
    query: s.m6ListSubmissionsQuerySchema,
    ok: pageSchema(s.m6SubmissionViewSchema),
    tag: 'submissions',
  }),
  route('get', '/submissions/{id}', {
    op: 'm6GetSubmission',
    summary: 'Détail d’une soumission : paquets et transmissions',
    access: 'm6.submission.read',
    params: id,
    ok: s.m6SubmissionDetailSchema,
    tag: 'submissions',
  }),

  // Paquets
  route('get', '/packages/{id}', {
    op: 'm6GetPackage',
    summary: 'Détail d’un paquet (fichiers, dernières validations)',
    access: 'm6.submission.read',
    params: id,
    ok: s.m6PackageViewSchema,
    tag: 'packages',
  }),
  route('post', '/packages/{id}/rep-xml', {
    op: 'm6ImportRepXml',
    summary: 'Importer et contrôler le XML REP (RT ou PI ; règles I06, I09, I10, I11)',
    access: 'm6.package.prepare',
    params: id,
    body: s.m6ImportRepXmlBodySchema,
    ok: s.m6RepXmlAnalysisSchema,
    errors: [...WRITE_ERRORS, LOCK_ERROR],
    tag: 'packages',
  }),
  route('post', '/packages/{id}/assemble', {
    op: 'm6AssemblePackage',
    summary: 'Assembler le paquet (arborescence, .zip, .tar.gz, manifeste SHA-256 et MD5)',
    access: 'm6.package.prepare',
    params: id,
    body: s.m6AssemblePackageBodySchema,
    ok: s.m6PackageViewSchema,
    errors: [...WRITE_ERRORS, LOCK_ERROR],
    events: ['submission.package.assembled'],
    tag: 'packages',
  }),
  route('post', '/packages/{id}/validate', {
    op: 'm6ValidatePackage',
    summary: 'Valider avant envoi (règles de Santé Canada, PDF, BioVigil)',
    access: 'm6.package.prepare',
    params: id,
    ok: s.m6ValidatePackageResponseSchema,
    errors: [...WRITE_ERRORS, LOCK_ERROR],
    events: ['submission.package.validated', 'submission.package.validation_failed'],
    tag: 'packages',
  }),
  route('post', '/packages/{id}/findings/{findingId}/accept', {
    op: 'm6AcceptFinding',
    summary: 'Accepter un avertissement de validation (raison obligatoire)',
    access: 'm6.finding.accept',
    params: s.m6FindingParamsSchema,
    body: s.m6ReasonBodySchema,
    ok: s.m6ValidationFindingViewSchema,
    errors: [...WRITE_ERRORS, LOCK_ERROR],
    tag: 'packages',
  }),
  route('post', '/packages/{id}/sign', {
    op: 'm6SignPackage',
    summary: 'Signer « submitted » le manifeste du paquet (une seule par Submission ; WORM)',
    access: 'm6.package.sign',
    params: id,
    body: s.m6SignPackageBodySchema,
    ok: s.m6PackageViewSchema,
    errors: [...WRITE_ERRORS, REAUTH_ERROR, LOCK_ERROR],
    events: ['submission.package.signed'],
    tag: 'packages',
  }),
  route('get', '/packages/{id}/download', {
    op: 'm6DownloadPackage',
    summary: 'Télécharger le paquet signé (.zip ou .tar.gz ; audit export)',
    access: 'm6.package.download',
    params: id,
    query: s.m6DownloadPackageQuerySchema,
    okContentType: 'application/octet-stream',
    okDescription: 'Archive du paquet',
    errors: [...READ_ERRORS, err(409, 'PACKAGE_INVALID_STATE (paquet non signé)')],
    tag: 'packages',
  }),
  route('post', '/packages/{id}/transmit', {
    op: 'm6TransmitPackage',
    summary: 'Mettre en file un paquet signé (mode paquet tant que la barrière §11.1 tient)',
    access: 'm6.transmission.send',
    params: id,
    body: s.m6TransmitPackageBodySchema,
    ok: s.m6TransmitPackageResponseSchema,
    status: 201,
    errors: [
      ...WRITE_ERRORS,
      err(
        409,
        'PACKAGE_INVALID_STATE, DOSSIER_TRANSMISSION_IN_FLIGHT, DIRECT_MODE_BLOCKED, CHANNEL_DISABLED',
      ),
    ],
    events: ['submission.transmission.queued'],
    tag: 'transmissions',
  }),

  // Transmissions
  route('get', '/transmissions', {
    op: 'm6ListTransmissions',
    summary: 'Journal des transmissions (filtres : autorité, canal, état, période, dossier)',
    access: 'm6.transmission.read',
    query: s.m6ListTransmissionsQuerySchema,
    ok: pageSchema(s.m6TransmissionViewSchema),
    tag: 'transmissions',
  }),
  route('get', '/transmissions/export', {
    op: 'm6ExportTransmissions',
    summary: 'Exporter le journal des transmissions (CSV ou PDF/A ; audit export)',
    access: 'm6.journal.export',
    query: s.m6ExportTransmissionsQuerySchema,
    okContentType: 'application/octet-stream',
    okDescription: 'Journal (text/csv ou application/pdf)',
    tag: 'transmissions',
  }),
  route('get', '/transmissions/{id}', {
    op: 'm6GetTransmission',
    summary: 'Détail d’une transmission : chronologie des accusés et preuves',
    access: 'm6.transmission.read',
    params: id,
    ok: s.m6TransmissionDetailSchema,
    tag: 'transmissions',
  }),
  route('post', '/transmissions/{id}/manual-record', {
    op: 'm6RecordManualTransmission',
    summary: 'Consigner un envoi manuel (preuves, accusés téléchargés, sentAt)',
    access: 'm6.transmission.send',
    params: id,
    body: s.m6ManualRecordBodySchema,
    ok: s.m6TransmissionViewSchema,
    events: ['submission.transmission.sent', 'submission.ack.received'],
    tag: 'transmissions',
  }),
  route('post', '/transmissions/{id}/cancel', {
    op: 'm6CancelTransmission',
    summary: 'Annuler une transmission non terminale (raison obligatoire)',
    access: 'm6.transmission.cancel',
    params: id,
    body: s.m6ReasonBodySchema,
    ok: s.m6TransmissionViewSchema,
    events: ['submission.transmission.cancelled'],
    tag: 'transmissions',
  }),
  route('post', '/transmissions/{id}/fallback', {
    op: 'm6StartFallback',
    summary: 'Lancer une transmission de repli sur un autre canal',
    access: 'm6.transmission.fallback',
    params: id,
    body: s.m6FallbackBodySchema,
    ok: s.m6TransmissionViewSchema,
    status: 201,
    events: ['submission.transmission.fallback_started'],
    tag: 'transmissions',
  }),

  // Accusés
  route('post', '/inbound/as2', {
    op: 'm6InboundAs2',
    summary: 'Récepteur AS2 (MDN, accusés ; message signé vérifié)',
    access: 'public',
    body: z.string(),
    bodyContentType: 'application/pkcs7-mime',
    okContentType: 'multipart/signed',
    okDescription: 'MDN synchrone',
    errors: [err(400, 'AS2_SIGNATURE_INVALID')],
    events: ['submission.ack.received'],
    tag: 'acknowledgements',
  }),
  route('post', '/acknowledgements/import', {
    op: 'm6ImportAcknowledgement',
    summary: 'Importer un accusé (ACK téléchargé, PDF de rejet, .eml) et proposer un rapprochement',
    access: 'm6.acknowledgement.manage',
    body: s.m6ImportAcknowledgementBodySchema,
    ok: s.m6ImportAcknowledgementResponseSchema,
    status: 201,
    events: ['submission.ack.received'],
    tag: 'acknowledgements',
  }),
  route('post', '/acknowledgements/{id}/match', {
    op: 'm6MatchAcknowledgement',
    summary: 'Rapprocher un accusé d’une transmission (réception officielle, rejet, ACK E2B)',
    access: 'm6.acknowledgement.manage',
    params: id,
    body: s.m6MatchAcknowledgementBodySchema,
    ok: s.m6MatchAcknowledgementResponseSchema,
    events: [
      'submission.receipt.confirmed',
      'submission.hc.validation_rejected',
      'submission.e2b.ack_received',
    ],
    tag: 'acknowledgements',
  }),

  // Canaux et certificats
  route('get', '/channels', {
    op: 'm6ListChannels',
    summary: 'Configurations des canaux (canal × autorité × environnement) et barrière',
    access: 'm6.channel.read',
    ok: z.array(s.m6ChannelConfigViewSchema),
    tag: 'channels',
  }),
  route('get', '/channels/{id}', {
    op: 'm6GetChannel',
    summary: 'Configuration d’un canal et état de la barrière du mode direct',
    access: 'm6.channel.read',
    params: id,
    ok: s.m6ChannelConfigViewSchema,
    tag: 'channels',
  }),
  route('put', '/channels/{id}', {
    op: 'm6UpdateChannel',
    summary: 'Modifier un canal ; mode direct = demande RA, soumise à la barrière §11.1',
    access: 'm6.channel.configure',
    params: id,
    body: s.m6UpdateChannelBodySchema,
    ok: s.m6ChannelConfigViewSchema,
    errors: [...WRITE_ERRORS, err(409, 'INVALID_STATE (DIRECT_MODE_BLOCKED)')],
    events: ['submission.channel.mode_changed'],
    tag: 'channels',
  }),
  route('post', '/channels/{id}/approve-direct', {
    op: 'm6ApproveDirectMode',
    summary: 'Co-approuver (QA) le passage d’un canal en mode direct',
    access: 'm6.channel.approve_direct',
    params: id,
    body: s.m6ApproveDirectModeBodySchema,
    ok: s.m6ChannelConfigViewSchema,
    errors: [...WRITE_ERRORS, REAUTH_ERROR, err(409, 'INVALID_STATE (DIRECT_MODE_BLOCKED)')],
    events: ['submission.channel.mode_changed'],
    tag: 'channels',
  }),
  route('get', '/certificates', {
    op: 'm6ListCertificates',
    summary: 'Lister les certificats (expiration)',
    access: 'm6.channel.read',
    ok: z.array(s.m6CertificateViewSchema),
    tag: 'channels',
  }),
  route('post', '/certificates', {
    op: 'm6RegisterCertificate',
    summary: 'Enregistrer un certificat public (PEM) et sa référence de coffre',
    access: 'm6.certificate.manage',
    body: s.m6RegisterCertificateBodySchema,
    ok: s.m6CertificateViewSchema,
    status: 201,
    events: ['submission.certificate.registered'],
    tag: 'channels',
  }),

  // Démarches externes
  route('get', '/enrollments', {
    op: 'm6ListEnrollments',
    summary: 'Démarches externes (§11.1) : état, responsable, preuves',
    access: 'm6.profile.read',
    ok: z.array(s.m6EnrollmentViewSchema),
    tag: 'enrollments',
  }),
  route('get', '/enrollments/{kind}', {
    op: 'm6GetEnrollment',
    summary: 'Démarche externe par type (essai et production)',
    access: 'm6.profile.read',
    params: s.m6EnrollmentParamsSchema,
    ok: z.array(s.m6EnrollmentViewSchema),
    tag: 'enrollments',
  }),
  route('put', '/enrollments/{kind}', {
    op: 'm6UpdateEnrollment',
    summary: 'Mettre à jour une démarche externe (preuve exigée pour test_passed et production)',
    access: 'm6.enrollment.manage',
    params: s.m6EnrollmentParamsSchema,
    body: s.m6UpdateEnrollmentBodySchema,
    ok: s.m6EnrollmentViewSchema,
    events: ['submission.enrollment.status_changed'],
    tag: 'enrollments',
  }),

  // Pannes
  route('get', '/outages', {
    op: 'm6ListOutages',
    summary: 'Pannes de canal (ouvertes ou closes) et échéances menacées',
    access: 'm6.transmission.read',
    query: s.m6ListOutagesQuerySchema,
    ok: pageSchema(s.m6OutageViewSchema),
    tag: 'outages',
  }),
  route('post', '/outages', {
    op: 'm6DeclareOutage',
    summary: 'Déclarer une panne de canal',
    access: 'm6.outage.manage',
    body: s.m6DeclareOutageBodySchema,
    ok: s.m6OutageViewSchema,
    status: 201,
    events: ['submission.channel.outage_declared'],
    tag: 'outages',
  }),
  route('patch', '/outages/{id}/close', {
    op: 'm6CloseOutage',
    summary: 'Clore une panne de canal',
    access: 'm6.outage.manage',
    params: id,
    body: s.m6CloseOutageBodySchema,
    ok: s.m6OutageViewSchema,
    events: ['submission.channel.outage_closed'],
    tag: 'outages',
  }),

  // Rapprochement et tableau de bord
  route('get', '/reconciliations', {
    op: 'm6ListReconciliations',
    summary: 'Rapports de rapprochement quotidiens',
    access: 'm6.reconciliation.review',
    query: s.m6ListReconciliationsQuerySchema,
    ok: pageSchema(s.m6ReconciliationViewSchema),
    tag: 'reconciliations',
  }),
  route('post', '/reconciliations/{id}/review', {
    op: 'm6ReviewReconciliation',
    summary: 'Revoir et signer (« reviewed ») un rapport de rapprochement',
    access: 'm6.reconciliation.review',
    params: id,
    body: s.m6ReviewReconciliationBodySchema,
    ok: s.m6ReconciliationViewSchema,
    errors: [...WRITE_ERRORS, REAUTH_ERROR],
    events: ['submission.reconciliation.reviewed'],
    tag: 'reconciliations',
  }),
  route('get', '/dashboard', {
    op: 'm6GetDashboard',
    summary: 'Indicateurs du tableau de bord M6',
    access: 'm6.dashboard.read',
    query: s.m6DashboardQuerySchema,
    ok: s.m6DashboardSchema,
    tag: 'dashboard',
  }),
  // Compléments de la suite M6 (M6-02)
  route('post', '/packages/{id}/sign-challenge', {
    op: 'm6CreatePackageSignChallenge',
    summary: 'Défi de signature « submitted » du manifeste (instantané calculé côté serveur)',
    access: 'm6.package.sign',
    params: id,
    ok: s.m6SignChallengeResponseSchema,
    errors: [...WRITE_ERRORS, LOCK_ERROR],
    tag: 'packages',
  }),
  route('post', '/packages/{id}/ectd-sequence', {
    op: 'm6ImportEctdSequence',
    summary: 'Importer et contrôler une séquence eCTD produite par un outil externe (ZIP)',
    access: 'm6.package.prepare',
    params: id,
    body: s.m6ImportEctdSequenceBodySchema,
    ok: s.m6PackageSummarySchema,
    errors: [...WRITE_ERRORS, LOCK_ERROR],
    events: [
      'submission.package.assembled',
      'submission.package.validated',
      'submission.package.validation_failed',
    ],
    tag: 'packages',
  }),
  route('get', '/packages/{id}/validation-runs', {
    op: 'm6ListValidationRuns',
    summary: 'Historique des exécutions de validation d’un paquet (constats et acceptations)',
    access: 'm6.submission.read',
    params: id,
    ok: s.m6ValidationRunListSchema,
    tag: 'packages',
  }),
  route('get', '/dossier-id-requests', {
    op: 'm6ListDossierIdRequests',
    summary: 'Lister les demandes de numéro de dossier',
    access: 'm6.profile.read',
    query: s.m6ListDossierIdRequestsQuerySchema,
    ok: pageSchema(s.m6DossierIdRequestViewSchema),
    tag: 'dossiers',
  }),
  route('post', '/dossier-id-requests/{id}/assign', {
    op: 'm6AssignDossierId',
    summary: 'Consigner le numéro de dossier reçu (demande « assigned », échéance respectée)',
    access: 'm6.dossier.manage',
    params: id,
    body: s.m6AssignDossierIdBodySchema,
    ok: s.m6DossierIdRequestViewSchema,
    tag: 'dossiers',
  }),
  route('get', '/transmissions/{id}/assistance', {
    op: 'm6GetTransmissionAssistance',
    summary: 'Assistance d’un envoi hors CESG (courriel, portail, télécopieur, USP)',
    access: 'm6.transmission.read',
    params: id,
    ok: s.m6TransmissionAssistanceSchema,
    tag: 'transmissions',
  }),
  route('get', '/board', {
    op: 'm6GetBoard',
    summary: 'Tableau de suivi : état, échéance, responsable et prochaine action',
    access: 'm6.dashboard.read',
    query: s.m6BoardQuerySchema,
    ok: s.m6BoardSchema,
    tag: 'dashboard',
  }),
  route('get', '/rep-versions', {
    op: 'm6ListRepVersions',
    summary: 'Versions des modèles REP consignées (veille M6_REP_VERSION_WATCH)',
    access: 'm6.profile.read',
    ok: z.array(s.m6RepVersionObservationSchema),
    tag: 'profile',
  }),
  route('post', '/rep-versions', {
    op: 'm6RecordRepVersion',
    summary: 'Consigner une version de modèle REP constatée manuellement',
    access: 'm6.profile.manage',
    body: s.m6RecordRepVersionBodySchema,
    ok: s.m6RepVersionObservationSchema,
    status: 201,
    tag: 'profile',
  }),
];
