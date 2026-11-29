/**
 * Événements `quality.*` de M7 (changements, déviations, CAPA, PNF, audits ; registre 04 §3.3).
 * Sans PII.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, uuidSchema } from '../../common.js';
import { defineEvent } from '../define.js';
import { m7ChangeStatusSchema, m7DeviationSourceSchema } from '../../m7/enums.js';
import { minimal, v1 } from './common.js';

/** Changement d'état d'une demande de changement (§3.2). */
export const qualityChangeStatusChanged = defineEvent({
  ...v1,
  name: 'quality.change.status_changed',
  payload: z
    .object({ changeId: uuidSchema, from: m7ChangeStatusSchema, to: m7ChangeStatusSchema })
    .strict(),
});

/** Déviation ouverte (y compris depuis un délai manqué ou un incident système). */
export const qualityDeviationOpened = defineEvent({
  ...v1,
  name: 'quality.deviation.opened',
  payload: z.object({ deviationId: uuidSchema, source: m7DeviationSourceSchema }).strict(),
});

/** CAPA à échéance prochaine (événement d'API). */
export const qualityCapaDueSoon = defineEvent({
  ...v1,
  name: 'quality.capa.due_soon',
  payload: z.object({ capaId: uuidSchema, ...minimal }).strict(),
});

/** CAPA close (événement d'API). */
export const qualityCapaClosed = defineEvent({
  ...v1,
  name: 'quality.capa.closed',
  payload: z.object({ capaId: uuidSchema, ...minimal }).strict(),
});

/** PNF en vigueur (version signée, date d'effet). */
export const qualitySopEffective = defineEvent({
  ...v1,
  name: 'quality.sop.effective',
  payload: z
    .object({ sopId: uuidSchema, versionId: uuidSchema, effectiveDate: isoDateSchema })
    .strict(),
});

/** Constat d'audit créé (événement d'API). */
export const qualityAuditFindingCreated = defineEvent({
  ...v1,
  name: 'quality.audit.finding_created',
  payload: z.object({ auditId: uuidSchema, findingId: uuidSchema, ...minimal }).strict(),
});

/** Événements `quality.*` (6). */
export const QUALITY_EVENTS = [
  qualityChangeStatusChanged,
  qualityDeviationOpened,
  qualityCapaDueSoon,
  qualityCapaClosed,
  qualitySopEffective,
  qualityAuditFindingCreated,
] as const;
