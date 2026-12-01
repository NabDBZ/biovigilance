/**
 * Événements publiés par M3 (préfixe `literature`, `M3_veille_bibliographique.md` §8 et
 * `04_registres_transverses.md` §3.3), `schemaVersion` 1, charges utiles strictes et **sans
 * PII** : identifiants, codes, dates, comptes.
 *
 * `summary` et `citation` (registre 04 §3.3) sont des textes bibliographiques bornés : la
 * citation (revue, année, volume, pages, identifiant) et le constat ne contiennent jamais de
 * donnée de patient (le descripteur minimal du patient reste dans M3 et M1) ni les coordonnées
 * de l'auteur. L'événement `literature.article.icsr_candidate_identified` est abandonné
 * (INT-06) : le cas passe par `POST /api/v1/m1/cases/from-literature`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, uuidSchema } from '../common.js';
import { defineEvent } from './define.js';
import {
  m3Day0BasisSchema,
  m3L1DecisionSchema,
  m3OutcomeTypeSchema,
  m3ScreenLevelSchema,
  m3SourceCodeSchema,
} from '../m3/enums.js';

const v1 = { schemaVersion: 1, owner: 'm3' } as const;
const count = z.number().int().nonnegative();
/** Code MedDRA (PT : 8 chiffres). */
const meddraPtCode = z.number().int().min(10000000).max(99999999);
/** Citation bibliographique (revue, année, volume, pages, PMID/DOI) : texte borné, sans PII. */
const citation = z.string().trim().min(1).max(1000);
/** Constat bibliographique (signal, RSA) : texte borné, sans donnée de patient. */
const summary = z.string().trim().min(1).max(2000);
/** Code d'erreur technique (jamais de message libre). */
const errorCode = z
  .string()
  .regex(/^[a-z][a-z0-9_.]*$/)
  .max(100);

/** Version de stratégie approuvée (e-sign `approved` du pv_head). */
export const literatureStrategyApproved = defineEvent({
  ...v1,
  name: 'literature.strategy.approved',
  payload: z
    .object({
      strategyId: uuidSchema,
      substanceId: uuidSchema,
      version: z.number().int().positive(),
      effectiveFrom: isoDateSchema,
      frequencyDays: z.number().int().positive(),
    })
    .strict(),
});

/** Exécution terminée (API ou import manuel validé) ; `SearchRecord` créé (DC-M3-03). */
export const literatureRunCompleted = defineEvent({
  ...v1,
  name: 'literature.run.completed',
  payload: z
    .object({
      runId: uuidSchema,
      strategyId: uuidSchema,
      sourceCode: m3SourceCodeSchema,
      windowFrom: isoDateSchema,
      windowTo: isoDateSchema,
      reportedCount: count,
      retrievedCount: count,
      newCount: count,
      searchRecordId: uuidSchema,
    })
    .strict(),
});

/** Exécution en échec après 3 tentatives (sans donnée personnelle). */
export const literatureRunFailed = defineEvent({
  ...v1,
  name: 'literature.run.failed',
  payload: z
    .object({
      runId: uuidSchema,
      strategyId: uuidSchema,
      sourceCode: m3SourceCodeSchema,
      attempts: z.number().int().positive(),
      error: errorCode,
    })
    .strict(),
});

/** Décision de tri (niveau 1 ou 2). */
export const literatureArticleScreened = defineEvent({
  ...v1,
  name: 'literature.article.screened',
  payload: z
    .object({
      articleId: uuidSchema,
      substanceId: uuidSchema,
      level: m3ScreenLevelSchema,
      decision: z.union([m3L1DecisionSchema, m3OutcomeTypeSchema]),
    })
    .strict(),
});

/** Cas de littérature confirmé par le PSQ (jour 0 calculé, §3.2). */
export const literatureCaseIdentified = defineEvent({
  ...v1,
  name: 'literature.case.identified',
  payload: z
    .object({
      outcomeId: uuidSchema,
      articleId: uuidSchema,
      substanceId: uuidSchema,
      day0: isoDateSchema,
      day0Basis: m3Day0BasisSchema,
      presumedOwnProduct: z.boolean(),
    })
    .strict(),
});

/** Cas transmis à M1 (`POST /api/v1/m1/cases/from-literature`, INT-06). */
export const literatureCaseHandedOff = defineEvent({
  ...v1,
  name: 'literature.case.handed_off',
  payload: z.object({ outcomeId: uuidSchema, m1CaseId: uuidSchema }).strict(),
});

/** Candidat signal (consommateur : M2). */
export const literatureSignalCandidateRaised = defineEvent({
  ...v1,
  name: 'literature.signal_candidate.raised',
  payload: z
    .object({
      outcomeId: uuidSchema,
      articleId: uuidSchema,
      substanceId: uuidSchema,
      meddraPtCode: meddraPtCode.optional(),
      summary,
      citation,
    })
    .strict(),
});

/** Constat pour le RSA (consommateur : M2). */
export const literatureAsrFindingRecorded = defineEvent({
  ...v1,
  name: 'literature.asr_finding.recorded',
  payload: z
    .object({
      outcomeId: uuidSchema,
      articleId: uuidSchema,
      substanceId: uuidSchema,
      type: m3OutcomeTypeSchema,
      summary,
      citation,
      /** Date telle que publiée (année, année-mois ou date complète). */
      publicationDate: z.string().regex(/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/),
    })
    .strict(),
});

/** Synthèse de la littérature de la période prête (consommateur : M2). */
export const literaturePeriodSummaryReady = defineEvent({
  ...v1,
  name: 'literature.period_summary.ready',
  payload: z
    .object({
      substanceId: uuidSchema,
      from: isoDateSchema,
      to: isoDateSchema,
      coverageOk: z.boolean(),
      documentVersionId: uuidSchema,
    })
    .strict(),
});

/** Tous les événements publiés par M3 (à déclarer dans `manifest.events` de M3). */
export const M3_EVENTS = [
  literatureStrategyApproved,
  literatureRunCompleted,
  literatureRunFailed,
  literatureArticleScreened,
  literatureCaseIdentified,
  literatureCaseHandedOff,
  literatureSignalCandidateRaised,
  literatureAsrFindingRecorded,
  literaturePeriodSummaryReady,
] as const;

/** Nom d'un événement `literature.*`. */
export type LiteratureEventName = (typeof M3_EVENTS)[number]['name'];
