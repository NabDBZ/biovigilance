/**
 * Indicateur et paramètres de configuration de la rédaction assistée par IA (IA-01 §4, §5.1, §8,
 * §11). Gérés par M0 (INT-15, `ConfigChangeRequest`) ; un paramètre absent vaut sa **valeur
 * prudente**, qui désactive tout appel réel (D1 : aucun appel avant QO-IA-02).
 *
 * Aucune valeur de prix, d'identifiant de modèle, de région ou de compte AWS n'est codée ici
 * (QO-IA-01) : les valeurs par défaut sont vides ou désactivées. Les secrets (clés, point de
 * terminaison authentifié) ne sont **jamais** des paramètres : ils viennent du coffre de
 * l'environnement par `@biovigil/config`.
 *
 * Clés `m2.ai.*` (format `<module>.<flag>`) : déclarées au manifeste de M2 comme indicateurs
 * (`M2_MANIFEST.featureFlags`), approbateur `qa` (demande `2026-12-04-ia-l1-contrats`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { uuidSchema, type JsonValue } from '../common.js';
import type { RoleCode } from '../authz.js';

/** Fournisseurs de modèle (IA-01 §4.2 ; choix par configuration, jamais par le code). */
export const AI_PROVIDER_KINDS = ['disabled', 'fake', 'bedrock', 'self_hosted'] as const;
/** Fournisseur de modèle. */
export type AiProviderKind = (typeof AI_PROVIDER_KINDS)[number];
/** Schéma d'un {@link AiProviderKind}. */
export const aiProviderKindSchema = z.enum(AI_PROVIDER_KINDS);

/** Définition d'un indicateur ou d'un paramètre de l'IA. */
export interface AiConfigDef {
  key: `m2.ai.${string}`;
  /** Valeur appliquée tant qu'aucun changement n'est approuvé (la plus prudente). */
  prudentDefault: JsonValue;
  /** Clé i18n de la description (`m2.flags.<clé>`). */
  descriptionKey: string;
  /** Rôle approbateur des changements. */
  approverRole: RoleCode;
  /** Question ouverte qui motive la valeur prudente. */
  openQuestion?: string;
  /** Justification de la valeur prudente (sans PII). */
  rationale: string;
  /** Exposé au navigateur par `GET /api/v1/m0/me` (indicateur booléen seulement). */
  clientVisible?: boolean;
}

const def = (
  key: `m2.ai.${string}`,
  prudentDefault: JsonValue,
  rationale: string,
  openQuestion?: string,
): AiConfigDef => ({
  key,
  prudentDefault,
  descriptionKey: `m2.flags.${key.slice('m2.'.length).replace(/\./g, '_')}`,
  approverRole: 'qa',
  ...(openQuestion ? { openQuestion } : {}),
  rationale,
});

/** Clé de l'indicateur général de la rédaction assistée. */
export const AI_ASR_DRAFTING_FLAG = 'm2.ai.asr_drafting.enabled';

/** Indicateurs de l'IA (IA-01 §10, lot L0 : désactivé, propriétaire `qa`). */
export const AI_FEATURE_FLAGS: readonly AiConfigDef[] = [
  {
    ...def(
      AI_ASR_DRAFTING_FLAG,
      false,
      'aucun appel à un modèle avant la validation conformité et Loi 25 du fournisseur (D1, option A)',
      'QO-IA-02',
    ),
    // L'écran de l'assistant (M2) n'est affiché que si ce flag est actif (`/me`.flags).
    clientVisible: true,
  },
];

/** Clés des paramètres de l'IA. */
export const AI_SETTING_KEYS = {
  provider: 'm2.ai.provider',
  modelId: 'm2.ai.model_id',
  region: 'm2.ai.bedrock.region',
  inferenceProfile: 'm2.ai.bedrock.inference_profile',
  providerOrganizationId: 'm2.ai.provider_organization_id',
  maxTokensPerReport: 'm2.ai.tokens.max_per_report',
  maxTokensPerMonth: 'm2.ai.tokens.max_per_month',
  maxRejectedSentenceRatio: 'm2.ai.verifier.max_rejected_sentence_ratio',
  selfHostedBaseUrl: 'm2.ai.self_hosted.base_url',
  selfHostedAllowedHosts: 'm2.ai.self_hosted.allowed_hosts',
  selfHostedPrivateHttpHosts: 'm2.ai.self_hosted.private_http_hosts',
  selfHostedRequireToken: 'm2.ai.self_hosted.require_token',
  selfHostedResponseFormat: 'm2.ai.self_hosted.response_format',
  selfHostedTimeoutMs: 'm2.ai.self_hosted.timeout_ms',
  selfHostedMaxRetries: 'm2.ai.self_hosted.max_retries',
  selfHostedJsonRepairAttempts: 'm2.ai.self_hosted.json_repair_attempts',
  selfHostedMaxOutputTokens: 'm2.ai.self_hosted.max_output_tokens',
} as const;

/**
 * Modes de sortie structurée du fournisseur auto-hébergé : `auto` essaie `response_format` de type
 * `json_schema`, puis se replie sur une consigne JSON stricte si le serveur le refuse ;
 * `json_schema` l'exige ; `prompt` n'envoie que la consigne.
 */
export const AI_SELF_HOSTED_RESPONSE_FORMATS = ['auto', 'json_schema', 'prompt'] as const;
/** Mode de sortie structurée du fournisseur auto-hébergé. */
export type AiSelfHostedResponseFormat = (typeof AI_SELF_HOSTED_RESPONSE_FORMATS)[number];

/** Nom d'hôte (DNS ou IPv4) en minuscules, sans port ni schéma. */
const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

/**
 * Liste de contrôle QA par section (IA-01 §7, lot L7) : items et contrôles automatiques, lus au
 * registre (schéma `aiQaChecklistSchema` de `review-api.ts`). Valeur prudente : les cinq items du
 * §7, dont trois vérifiés automatiquement (chiffres, citations ouvertes, « [À JUSTIFIER] »).
 */
export const AI_QA_CHECKLIST_SETTING_DEF: AiConfigDef = def(
  'm2.ai.review.qa_checklist',
  [
    { code: 'figures_match_snapshot', auto: 'figures' },
    { code: 'citations_opened', auto: 'citations_opened' },
    { code: 'no_to_justify', auto: 'to_justify' },
    { code: 'monograph_consistency' },
    { code: 'language_terminology' },
  ],
  'cinq items du §7 d’IA-01, dont trois vérifiés automatiquement ; liste définitive à valider par l’AQ',
  'QO-IA-10',
);

/** Paramètres de l'IA (registre de configuration). */
export const AI_SETTINGS: readonly AiConfigDef[] = [
  def(
    AI_SETTING_KEYS.provider,
    'disabled',
    'aucun fournisseur actif ; `fake` pour la CI et les démos',
    'QO-IA-01',
  ),
  def(
    AI_SETTING_KEYS.modelId,
    '',
    'identifiant du modèle à confirmer sur la fiche officielle du fournisseur',
    'QO-IA-01',
  ),
  def(
    AI_SETTING_KEYS.region,
    '',
    'aucune région canadienne confirmée pour le modèle ; aucune région par défaut',
    'QO-IA-01',
  ),
  def(
    AI_SETTING_KEYS.inferenceProfile,
    '',
    'profil d’inférence à confirmer (résidence des données)',
    'QO-IA-01',
  ),
  def(
    AI_SETTING_KEYS.providerOrganizationId,
    '',
    'organisation du fournisseur au référentiel, contrôlée par TransferGuard ; vide = refus',
    'QO-IA-02',
  ),
  def(
    AI_SETTING_KEYS.maxTokensPerReport,
    0,
    'plafond de jetons par rapport : 0 = aucun appel réel',
    'QO-IA-08',
  ),
  def(
    AI_SETTING_KEYS.maxTokensPerMonth,
    0,
    'plafond mensuel de jetons : 0 = aucun appel réel',
    'QO-IA-08',
  ),
  def(
    AI_SETTING_KEYS.maxRejectedSentenceRatio,
    0.2,
    'au-delà de 20 % de phrases rejetées, la section est à rédiger manuellement',
    'QO-IA-06',
  ),
  AI_QA_CHECKLIST_SETTING_DEF,
  // Fournisseur auto-hébergé (options B/C d'IA-01 §4.2) : point de terminaison HTTP de type
  // « chat completions » dans le réseau privé de Biomed. Le jeton porteur éventuel vient de
  // l'environnement (`AI_SELF_HOSTED_API_TOKEN`), jamais du registre.
  def(
    AI_SETTING_KEYS.selfHostedBaseUrl,
    '',
    'URL de base du serveur d’inférence (ex. https://<hôte interne>/v1) ; vide = non configuré',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedAllowedHosts,
    [],
    'liste blanche des hôtes du serveur d’inférence ; vide = aucun hôte permis',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedPrivateHttpHosts,
    [],
    'hôtes internes permis sans TLS (réseau privé seulement) ; vide = HTTPS obligatoire',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedRequireToken,
    true,
    'jeton porteur exigé (variable AI_SELF_HOSTED_API_TOKEN) ; absent = aucun appel',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedResponseFormat,
    'auto',
    'sortie JSON imposée par schéma si le serveur l’accepte, sinon consigne JSON stricte',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedTimeoutMs,
    120_000,
    'délai maximal d’une requête HTTP au serveur d’inférence (2 minutes)',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedMaxRetries,
    1,
    'une seule reprise après une erreur transitoire (réseau, délai, 429, 5xx)',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedJsonRepairAttempts,
    1,
    'une seule demande de correction après un JSON invalide ; ensuite, rédaction manuelle',
    'QO-IA-11',
  ),
  def(
    AI_SETTING_KEYS.selfHostedMaxOutputTokens,
    0,
    'taille maximale d’une réponse du serveur d’inférence : 0 = aucun appel réel',
    'QO-IA-11',
  ),
];

/** Valeurs typées des paramètres de l'IA. */
export const aiSettingsSchema = z
  .object({
    enabled: z.boolean(),
    provider: aiProviderKindSchema,
    /** Vide = non configuré. */
    modelId: z.string().max(200),
    region: z
      .string()
      .max(40)
      .regex(/^([a-z]{2}(-[a-z]+)+-\d)?$/, 'code de région attendu'),
    inferenceProfile: z.string().max(200),
    /** UUID de l'organisation du fournisseur, ou vide. */
    providerOrganizationId: z.union([z.literal(''), uuidSchema]),
    maxTokensPerReport: z.number().int().min(0),
    maxTokensPerMonth: z.number().int().min(0),
    maxRejectedSentenceRatio: z.number().min(0).max(1),
    /** URL de base (`https://…/v1`) ; vide = non configuré. Contrôlée par le fournisseur. */
    selfHostedBaseUrl: z.union([z.literal(''), z.string().url().max(500)]),
    /** Hôtes permis (noms en minuscules, sans port). */
    selfHostedAllowedHosts: z.array(z.string().regex(HOSTNAME, 'nom d’hôte attendu')).max(20),
    /** Hôtes internes permis en HTTP (sous-ensemble des hôtes permis). */
    selfHostedPrivateHttpHosts: z.array(z.string().regex(HOSTNAME, 'nom d’hôte attendu')).max(20),
    selfHostedRequireToken: z.boolean(),
    selfHostedResponseFormat: z.enum(AI_SELF_HOSTED_RESPONSE_FORMATS),
    selfHostedTimeoutMs: z.number().int().min(1_000).max(900_000),
    selfHostedMaxRetries: z.number().int().min(0).max(5),
    selfHostedJsonRepairAttempts: z.number().int().min(0).max(3),
    selfHostedMaxOutputTokens: z.number().int().min(0),
  })
  .strict();
/** Valeurs typées des paramètres de l'IA. */
export type AiSettings = z.infer<typeof aiSettingsSchema>;

/** Paramètres prudents : IA désactivée, aucun fournisseur, plafonds nuls. */
export const AI_PRUDENT_SETTINGS: AiSettings = aiSettingsSchema.parse({
  enabled: AI_FEATURE_FLAGS.find((d) => d.key === AI_ASR_DRAFTING_FLAG)?.prudentDefault,
  ...Object.fromEntries(
    Object.entries(AI_SETTING_KEYS).map(([name, key]) => [
      name,
      AI_SETTINGS.find((d) => d.key === key)?.prudentDefault,
    ]),
  ),
});
