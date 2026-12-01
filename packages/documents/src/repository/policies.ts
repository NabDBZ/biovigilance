/**
 * Politiques par type de document (`document_type_policies`, M0 §5.2) : plan de signatures,
 * numérotation, conservation par défaut, revue périodique.
 *
 * Plan de signatures (`required_steps`) : `[{order, meaning, role?, designation?, minSigners?}]`.
 * - `role` : rôle RBAC exigé du signataire (ex. `qa`) ;
 * - `designation` : désignation réglementaire exigée (`PersonRegulatoryRole`, ex. `qhp`) ;
 * - `minSigners` : nombre de signataires distincts (une étape par signataire) ;
 * - une étape `authored` sans rôle est attribuée à l'auteur de la version.
 *
 * Dans `signature_steps.assignee_role`, une désignation est notée `@<désignation>` et se combine
 * au rôle par `+` (ex. `pv_head+@pv_head`) : la table n'a pas de colonne dédiée.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  REGULATORY_ROLES,
  SIGNATURE_MEANINGS,
  type RegulatoryRole,
  type SignatureMeaning,
  type SignaturePlanStep,
  type UUID,
} from '@biovigil/contracts';
import { z } from 'zod';

/** Étape d'un plan de signatures déclaré par une politique. */
export const policyStepSchema = z
  .object({
    order: z.number().int().positive(),
    meaning: z.enum(SIGNATURE_MEANINGS),
    role: z.string().min(1).max(50).optional(),
    designation: z.enum(REGULATORY_ROLES).optional(),
    minSigners: z.number().int().min(1).max(10).optional(),
  })
  .strict();

/** Étape déclarée par une politique. */
export type PolicyStep = z.infer<typeof policyStepSchema>;

/** Plan déclaré par une politique. */
export const policyStepsSchema = z.array(policyStepSchema).max(20);

/** Rang d'une signification dans l'ordre des signatures (une étape attend les rangs inférieurs). */
export const MEANING_RANK: Readonly<Record<SignatureMeaning, number>> = {
  authored: 0,
  reviewed: 1,
  acknowledged: 1,
  witnessed: 1,
  approved: 2,
  submitted: 3,
};

/** Significations portées par un plan de version (`submitted` est apposée par M6). */
export const PLAN_MEANINGS: readonly SignatureMeaning[] = [
  'authored',
  'reviewed',
  'approved',
  'acknowledged',
  'witnessed',
];

/** Étape concrète d'une version (avant insertion). */
export interface PlannedStep {
  order: number;
  meaning: SignatureMeaning;
  assigneeUserId?: UUID;
  assigneeRole?: string;
}

/** Encode rôle et désignation dans `assignee_role`. */
export function encodeAssigneeRole(
  role?: string,
  designation?: RegulatoryRole,
): string | undefined {
  const parts = [...(role ? [role] : []), ...(designation ? [`@${designation}`] : [])];
  return parts.length ? parts.join('+') : undefined;
}

/** Décode `assignee_role`. */
export function decodeAssigneeRole(value: string | null | undefined): {
  role?: string;
  designation?: RegulatoryRole;
} {
  const out: { role?: string; designation?: RegulatoryRole } = {};
  for (const part of (value ?? '').split('+').filter(Boolean)) {
    if (part.startsWith('@')) {
      const d = part.slice(1);
      if ((REGULATORY_ROLES as readonly string[]).includes(d))
        out.designation = d as RegulatoryRole;
    } else out.role = part;
  }
  return out;
}

/** Lit le plan d'une politique (`VALIDATION` si la politique est mal formée). */
export function parsePolicySteps(value: unknown): PolicyStep[] {
  const parsed = policyStepsSchema.safeParse(value);
  if (!parsed.success) {
    throw new BiovigilError('VALIDATION', 'core.documents.errors.invalidSignaturePolicy', {
      issues: parsed.error.issues.length,
    });
  }
  return parsed.data;
}

/**
 * Plan concret d'une version : étapes ordonnées 1…n (par signification puis ordre déclaré) ;
 * `minSigners` donne autant d'étapes ; `authored` sans rôle → l'auteur.
 */
export function expandPlan(
  source: { policy?: PolicyStep[]; override?: SignaturePlanStep[] },
  authorId: UUID,
): PlannedStep[] {
  const raw: (PlannedStep & { rank: number; declared: number })[] = [];
  if (source.override && source.override.length > 0) {
    for (const s of source.override) {
      raw.push({
        order: 0,
        meaning: s.meaning,
        ...(s.assigneeUserId ? { assigneeUserId: s.assigneeUserId } : {}),
        ...(s.assigneeRole ? { assigneeRole: s.assigneeRole } : {}),
        rank: MEANING_RANK[s.meaning],
        declared: s.order,
      });
    }
  } else {
    for (const s of source.policy ?? []) {
      const role = encodeAssigneeRole(s.role, s.designation);
      for (let i = 0; i < (s.minSigners ?? 1); i++) {
        raw.push({
          order: 0,
          meaning: s.meaning,
          ...(role ? { assigneeRole: role } : {}),
          ...(!role && s.meaning === 'authored' ? { assigneeUserId: authorId } : {}),
          rank: MEANING_RANK[s.meaning],
          declared: s.order,
        });
      }
    }
  }
  for (const s of raw) {
    if (!PLAN_MEANINGS.includes(s.meaning)) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.planMeaning', {
        meaning: s.meaning,
      });
    }
  }
  return raw
    .sort((a, b) => a.rank - b.rank || a.declared - b.declared)
    .map((s, i) => ({
      order: i + 1,
      meaning: s.meaning,
      ...(s.assigneeUserId ? { assigneeUserId: s.assigneeUserId } : {}),
      ...(s.assigneeRole ? { assigneeRole: s.assigneeRole } : {}),
    }));
}

/** Motifs d'un plan incomplet (vide si le plan est complet). */
export function planProblems(steps: readonly PlannedStep[]): string[] {
  const problems: string[] = [];
  if (!steps.some((s) => s.meaning === 'approved')) problems.push('approved_step_missing');
  for (const s of steps) {
    if (!s.assigneeUserId && !s.assigneeRole) problems.push(`step_${s.order}_unassigned`);
  }
  return problems;
}

/** Jetons acceptés dans un motif de numérotation. */
export const NUMBERING_TOKENS = /\{(year|area|type|seq(?::(\d))?)\}/g;

/** Motif de numérotation par défaut (`BIO-DOC-AAAA-NNNNNN`, M0 §5.2). */
export const DEFAULT_NUMBERING_PATTERN = 'BIO-DOC-{year}-{seq:6}';
