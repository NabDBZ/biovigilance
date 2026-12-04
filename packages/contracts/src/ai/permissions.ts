/**
 * Permissions et type de tâche de la rédaction assistée par IA du RSA (IA-01 §1, §5.4, §7).
 *
 * Les codes gardent le préfixe `m2.` : la fonction appartient au module M2 (rapports) et ses
 * permissions sont déclarées par le manifeste de M2 (`M2_MANIFEST`). Rôles proposés à partir de la
 * matrice M2 §4 (ligne « Compilation et rédaction RSA/RSSP ») ; à confirmer par M0 et le `pv_head`
 * (demande de contrat `2026-12-04-ia-l1-contrats`).
 *
 * L'IA ne signe jamais, ne change jamais de statut, ne transmet jamais rien : aucune de ces
 * permissions n'ouvre une signature, une transition d'état ou une transmission.
 *
 * @packageDocumentation
 */
import type { RoleCode } from '../authz.js';
import type { TaskTypeDef } from '../tasks.js';
import type { M2PermissionDef } from '../m2/permissions.js';

function perm<C extends `m2.ai_draft.${string}`>(
  code: C,
  defaultRoles: RoleCode[],
): M2PermissionDef & { code: C } {
  return { code, labelKey: `m2.permissions.${code.slice('m2.'.length)}`, defaultRoles };
}

/** Permissions de la rédaction assistée par IA (IA-01). */
export const AI_DRAFT_PERMISSIONS = [
  /**
   * Demander un brouillon (bouton « Préparer un brouillon avec l'assistant », choix des sources,
   * régénération d'une section) : rédacteurs du RSA (M2 §4, « Compilation et rédaction »).
   */
  perm('m2.ai_draft.request', ['pv_head', 'pv_specialist', 'medical_reviewer']),
  /** Accepter, refuser ou modifier les suggestions de l'IA ; ouvrir les citations. */
  perm('m2.ai_draft.review', ['pv_head', 'pv_specialist', 'medical_reviewer']),
  /**
   * Cocher la liste de contrôle QA d'une section (IA-01 §7) : PSQ et assurance qualité. La
   * séparation des tâches (le rédacteur d'une section n'en fait pas la QA) est une politique ABAC
   * du lot L7.
   */
  perm('m2.ai_draft.qa', ['pv_head', 'medical_reviewer', 'qa']),
  /**
   * Lire les sources et passages enregistrés (visionneuse, IA-01 §6) : relecteurs des suggestions
   * (`m2.ai_draft.review`) et assurance qualité.
   */
  perm('m2.ai_draft.read', ['pv_head', 'pv_specialist', 'medical_reviewer', 'qa']),
  /** Enregistrer une source et ses passages (lot L3 ; appelé par le pipeline L4). */
  perm('m2.ai_draft.ingest', ['pv_head', 'pv_specialist']),
] as const satisfies readonly M2PermissionDef[];

/** Code d'une permission de la rédaction assistée. */
export type AiDraftPermissionCode = (typeof AI_DRAFT_PERMISSIONS)[number]['code'];

/** Code du type de tâche « relire le brouillon de l'assistant ». */
export const AI_DRAFT_REVIEW_TASK_TYPE = 'm2.ai_draft_review';

/**
 * Types de tâches de la rédaction assistée (IA-01 §5.4) : une tâche est créée pour le spécialiste
 * PV quand le brouillon est prêt. Libellés : `core.work.taskTypes.m2_ai_draft_review` (FR, EN).
 */
export const AI_DRAFT_TASK_TYPES: readonly TaskTypeDef[] = [
  {
    code: AI_DRAFT_REVIEW_TASK_TYPE,
    module: 'm2',
    titleKey: 'm2.tasks.ai_draft_review',
    defaultRole: 'pv_specialist',
    requiresOutcome: true,
  },
];
