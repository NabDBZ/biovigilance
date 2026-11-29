/**
 * Règles d'échéance propres à M0 (`M0_socle.md` §6.2 ; registre `04_registres_transverses.md`
 * §2, lignes 5 à 10). Les lignes 1 à 4 sont retirées (transférées à M7, C-03 et INT-16).
 *
 * Chaque règle est construite à partir de son entrée du **registre généré**
 * (`RULE_CODE_REGISTRY`) : code, module, forme de calcul et base légale en proviennent, et la
 * déclaration échoue au chargement si la forme diverge. Les durées « paramètre » sont les valeurs
 * par défaut de la spec ; aucun report de jour férié (`holidayPolicy: 'none'`, QO-06).
 *
 * Points de spec non représentables par une seule règle (traités à la planification) :
 * - `CORE_ARCHIVE_READABILITY_CHECK` : « 30 jours après un changement majeur » = plafond
 *   `ScheduleInput.notAfter` (jour du changement + 30) sur la règle de 365 jours ;
 * - `CORE_DOC_PERIODIC_REVIEW` : la durée vient de `DocumentTypePolicy.periodic_review_months`
 *   (24 mois proposés, **à confirmer**) ; une politique plus courte passe par `notAfter`.
 *
 * Sous-chemin d'export à ajouter par l'orchestrateur (ce lot ne modifie ni `package.json` ni
 * `src/index.ts`).
 *
 * @packageDocumentation
 */
import {
  defineDeadlineRule,
  type DeadlineComputation,
  type DeadlineRuleDef,
  type Recipient,
} from '../deadlines.js';
import { findRegisteredRule } from '../registry/index.js';

type M0RuleSpec = Pick<DeadlineRuleDef, 'computation' | 'evidenceKinds'> &
  Partial<Pick<DeadlineRuleDef, 'reminders' | 'escalation' | 'taskType'>>;

const keyOf = (code: string) => code.slice('CORE_'.length).toLowerCase();

/** Déclare une règle de M0 à partir du registre (code, module, forme et base légale contrôlés). */
export function m0Rule(code: string, spec: M0RuleSpec): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || reg.code !== code || reg.module !== 'm0' || reg.status !== 'active') {
    throw new Error(`${code} : règle M0 active absente du registre 04 §2`);
  }
  if (reg.shape !== spec.computation.kind) {
    throw new Error(`${code} : forme « ${spec.computation.kind} », registre « ${reg.shape} »`);
  }
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm0',
    titleKey: `core.deadlines.rules.${keyOf(code)}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `core.deadlines.rules.${keyOf(code)}.day0`,
    holidayPolicy: 'none',
    ...spec,
  });
}

const owner: Recipient = { owner: true };
const qa: Recipient = { role: 'qa' };
const days = (n: number): DeadlineComputation => ({ kind: 'calendar_days', days: n });

/** Durée par défaut de la revue périodique d'un document (24 mois proposés, à confirmer). */
export const CORE_DEFAULT_PERIODIC_REVIEW_MONTHS = 24;
/** Délai par défaut d'une étape de signature (paramètre, 3 jours civils). */
export const CORE_DEFAULT_SIGNATURE_STEP_DAYS = 3;
/** Délai par défaut de la revue des items d'import (paramètre, 30 jours civils). */
export const CORE_DEFAULT_IMPORT_REVIEW_DAYS = 30;
/** Délai de la vérification après un changement majeur (plafond `notAfter`). */
export const CORE_ARCHIVE_CHECK_AFTER_MAJOR_CHANGE_DAYS = 30;

/** Vérification de la lisibilité des archives (REQ-M0-046 ; **à confirmer**). */
export const CORE_ARCHIVE_READABILITY_CHECK = m0Rule('CORE_ARCHIVE_READABILITY_CHECK', {
  computation: days(365),
  reminders: [
    { offset: 'P-10D', to: [qa] },
    { offset: 'P0D', to: [qa] },
  ],
  escalation: [{ at: 'P0D', to: [qa] }],
  evidenceKinds: ['document_signed'],
});

/** Revue périodique d'un document (remplace `M7_SOP_REVIEW`). */
export const CORE_DOC_PERIODIC_REVIEW = m0Rule('CORE_DOC_PERIODIC_REVIEW', {
  computation: { kind: 'months', months: CORE_DEFAULT_PERIODIC_REVIEW_MONTHS },
  reminders: [
    { offset: 'P-30D', to: [owner] },
    { offset: 'P-10D', to: [owner] },
    { offset: 'P0D', to: [owner] },
  ],
  escalation: [
    { at: 'P0D', to: [owner] },
    { at: 'P1D', to: [qa] },
  ],
  evidenceKinds: ['document_signed'],
});

/**
 * Étape de signature en attente (délai interne). Le propriétaire de l'échéance est le
 * signataire ; l'escalade vers le propriétaire du document passe par le destinataire `userId`
 * fourni par le service documentaire (la règle ne peut nommer ce propriétaire).
 */
export const CORE_SIGNATURE_STEP = m0Rule('CORE_SIGNATURE_STEP', {
  computation: days(CORE_DEFAULT_SIGNATURE_STEP_DAYS),
  reminders: [
    { offset: 'P-1D', to: [owner] },
    { offset: 'P0D', to: [owner] },
  ],
  escalation: [{ at: 'P0D', to: [owner] }],
  evidenceKinds: ['document_signed'],
});

/** Fin d'accès d'un compte inspecteur (`access_expires_at`, forme `explicit`). */
export const CORE_INSPECTOR_ACCESS_EXPIRY = m0Rule('CORE_INSPECTOR_ACCESS_EXPIRY', {
  computation: { kind: 'explicit' },
  reminders: [
    { offset: 'P-2D', to: [qa] },
    { offset: 'P0D', to: [qa] },
  ],
  escalation: [{ at: 'P0D', to: [qa] }],
  evidenceKinds: ['entity_state'],
});

/** Examen des documents admissibles à la destruction. */
export const CORE_DISPOSAL_REVIEW = m0Rule('CORE_DISPOSAL_REVIEW', {
  computation: days(90),
  reminders: [
    { offset: 'P-10D', to: [owner] },
    { offset: 'P0D', to: [owner] },
  ],
  escalation: [
    { at: 'P0D', to: [owner] },
    { at: 'P1D', to: [qa] },
  ],
  evidenceKinds: ['entity_state'],
});

/** Revue des items d'import à confirmer. */
export const CORE_IMPORT_REVIEW = m0Rule('CORE_IMPORT_REVIEW', {
  computation: days(CORE_DEFAULT_IMPORT_REVIEW_DAYS),
  reminders: [
    { offset: 'P-5D', to: [owner] },
    { offset: 'P0D', to: [owner] },
  ],
  escalation: [
    { at: 'P0D', to: [owner] },
    { at: 'P1D', to: [qa] },
  ],
  evidenceKinds: ['entity_state'],
});

/** Les 6 règles datées de M0 (à déclarer dans `manifest.deadlineRules` de M0). */
export const CORE_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  CORE_ARCHIVE_READABILITY_CHECK,
  CORE_DOC_PERIODIC_REVIEW,
  CORE_SIGNATURE_STEP,
  CORE_INSPECTOR_ACCESS_EXPIRY,
  CORE_DISPOSAL_REVIEW,
  CORE_IMPORT_REVIEW,
];
