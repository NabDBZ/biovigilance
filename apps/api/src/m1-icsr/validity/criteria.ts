/**
 * Validité d'un signalement et jour 0 (lot M1-17) — fonctions pures.
 *
 * - REQ-M1-006 : les 4 critères minimaux (déclarant identifiable, patient identifiable, produit
 *   suspect, effet) doivent figurer dans des **champs structurés** ; un critère marqué rempli sans
 *   descripteur structuré est refusé. Un groupe de patients ne fait pas un cas tant que chaque
 *   patient n'est pas identifié.
 * - REQ-M1-005, QO-16 : le jour 0 est le jour où les 4 critères sont connus de Biomed **ou de la
 *   partie mandatée** (partenaire, prestataire). Un critère reçu de la partie mandatée est connu
 *   depuis `partnerReceivedAt` (valeur prudente : la plus ancienne date) ; un critère obtenu après
 *   la réception par Biomed (suivi) est connu à sa date d'obtention.
 *
 * @packageDocumentation
 */
import type { IsoInstant, UUID } from '@biovigil/contracts';
import type { AgeGroup, AgeUnit, ReporterQualification, Sex } from '@biovigil/contracts/m1';
import { fail } from '../common/platform.js';
import {
  earliest,
  latest,
  toMs,
  torontoCalendarDaysBetween,
  torontoIsoDate,
} from '../common/time.js';
import type { StoredCriteria, StoredCriterion } from '../store/model.js';

/** Les 4 critères minimaux. */
export const CRITERIA = ['reporter', 'patient', 'suspectProduct', 'event'] as const;
/** Nom d'un critère minimal. */
export type CriterionName = (typeof CRITERIA)[number];

/** Critère saisi (forme de `minimumCriterionSchema`). */
export interface CriterionInput {
  met: boolean;
  metAt?: IsoInstant;
  evidenceAttachmentId?: UUID;
  note?: string;
}

/**
 * Descripteurs structurés présents (sans PII : présences, codes, valeurs non identifiantes).
 * Extension du corps `POST /intakes/{id}/validity` (demande `2026-11-29-m1-domaine.md`).
 */
export interface StructuredDescriptors {
  reporter?: {
    qualification?: ReporterQualification;
    hasName?: boolean;
    hasInitials?: boolean;
    hasContact?: boolean;
  };
  patient?: {
    ageAtOnset?: { value: number; unit: AgeUnit };
    ageGroup?: AgeGroup;
    hasBirthDate?: boolean;
    sex?: Sex;
    hasInitials?: boolean;
    hasRecordNumber?: boolean;
  };
  suspectProduct?: {
    nameAsReported?: string;
    productPresentationId?: UUID;
    substanceName?: string;
  };
  event?: { described?: boolean; lltCode?: number };
  /** Nombre de patients décrits (> 1 : groupe, chaque patient doit être identifié). */
  patientCount?: number;
}

/** Vrai si le critère est appuyé par au moins un descripteur structuré. */
export function hasStructuredDescriptor(name: CriterionName, d: StructuredDescriptors): boolean {
  switch (name) {
    case 'reporter': {
      const r = d.reporter;
      return Boolean(
        r &&
          (r.hasName ||
            r.hasInitials ||
            r.hasContact ||
            (r.qualification !== undefined && r.qualification !== 'unknown')),
      );
    }
    case 'patient': {
      const p = d.patient;
      if (!p || (d.patientCount ?? 1) > 1) return false;
      return Boolean(
        p.ageAtOnset ||
          p.ageGroup ||
          p.hasBirthDate ||
          p.hasInitials ||
          p.hasRecordNumber ||
          (p.sex !== undefined && p.sex !== 'unknown'),
      );
    }
    case 'suspectProduct': {
      const s = d.suspectProduct;
      return Boolean(
        s && (s.nameAsReported?.trim() || s.productPresentationId || s.substanceName?.trim()),
      );
    }
    case 'event': {
      const e = d.event;
      return Boolean(e && (e.described || e.lltCode));
    }
  }
}

/** Résultat de l'évaluation des 4 critères. */
export interface CriteriaEvaluation {
  valid: boolean;
  missing: CriterionName[];
  /** Critères structurés retenus, avec l'instant de connaissance (`knownAt`). */
  criteria: StoredCriteria;
  /** Jour 0 (instant) si les 4 critères sont remplis. */
  day0At?: IsoInstant;
  /** Jour 0 (date civile HE). */
  day0?: string;
}

/** Contexte temporel de l'intake (réception par Biomed et par la partie mandatée). */
export interface AwarenessContext {
  receivedAt: IsoInstant;
  partnerReceivedAt?: IsoInstant;
  /** Instant courant (aucune date de connaissance dans le futur). */
  now: IsoInstant;
  /** QO-16 : la connaissance par la partie mandatée fait courir le jour 0 (prudent : vrai). */
  partnerAwarenessStartsClock: boolean;
}

/**
 * Évalue les 4 critères et calcule le jour 0.
 *
 * @throws VALIDATION `structured_field_required` si un critère est marqué rempli sans champ
 *   structuré (REQ-M1-006) ; `met_at_in_future` si une date de connaissance est postérieure à
 *   maintenant ; `met_at_required` si un critère rempli n'a pas de date.
 */
export function evaluateCriteria(
  input: Record<CriterionName, CriterionInput>,
  descriptors: StructuredDescriptors,
  when: AwarenessContext,
): CriteriaEvaluation {
  const criteria: StoredCriteria = {};
  const missing: CriterionName[] = [];
  for (const name of CRITERIA) {
    const c = input[name];
    if (!c.met) {
      missing.push(name);
      criteria[name] = stripUndefined({
        met: false,
        note: c.note,
        evidenceAttachmentId: c.evidenceAttachmentId,
      });
      continue;
    }
    if (!c.metAt) fail('VALIDATION', 'met_at_required', { criterion: name });
    if (toMs(c.metAt) > toMs(when.now)) fail('VALIDATION', 'met_at_in_future', { criterion: name });
    if (!hasStructuredDescriptor(name, descriptors)) {
      fail('VALIDATION', 'structured_field_required', {
        criterion: name,
        ...(name === 'patient'
          ? { accepted: 'age|ageGroup|birthDate|sex|initials|recordNumber' }
          : {}),
      });
    }
    criteria[name] = stripUndefined({
      met: true,
      metAt: c.metAt,
      knownAt: knownAt(c.metAt, when),
      evidenceAttachmentId: c.evidenceAttachmentId,
      note: c.note,
    });
  }
  if (missing.length) return { valid: false, missing, criteria };
  const day0At = latest(...CRITERIA.map((n) => criteria[n]?.knownAt));
  if (!day0At) fail('VALIDATION', 'day0_undetermined');
  return { valid: true, missing, criteria, day0At, day0: torontoIsoDate(day0At) };
}

/**
 * Instant de connaissance d'un critère : un élément déjà présent à la réception par Biomed était
 * connu de la partie mandatée dès `partnerReceivedAt` (si plus ancien et si QO-16 le prévoit).
 */
export function knownAt(metAt: IsoInstant, when: AwarenessContext): IsoInstant {
  if (
    when.partnerAwarenessStartsClock &&
    when.partnerReceivedAt &&
    toMs(metAt) <= toMs(when.receivedAt)
  ) {
    return earliest(metAt, when.partnerReceivedAt) ?? metAt;
  }
  return new Date(toMs(metAt)).toISOString();
}

/**
 * Jour 0 après l'obtention d'un critère manquant (`incomplete` → `valid`) : date d'obtention du
 * dernier critère (§3.2), soit le plus récent des instants de connaissance.
 */
export function day0FromCriteria(criteria: StoredCriteria): IsoInstant | undefined {
  const all = CRITERIA.map((n) => criteria[n]);
  if (!all.every((c): c is StoredCriterion => Boolean(c?.met && c.knownAt))) return undefined;
  return latest(...all.map((c) => c.knownAt));
}

/**
 * Ponctualité du partenaire (`M1_PARTNER_INBOUND_TIMELINESS`, indicateur seulement) : jours civils
 * HE entre la connaissance par le partenaire et la réception par Biomed.
 */
export function partnerDelayDays(partnerReceivedAt: IsoInstant, receivedAt: IsoInstant): number {
  return Math.max(0, torontoCalendarDaysBetween(partnerReceivedAt, receivedAt));
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
