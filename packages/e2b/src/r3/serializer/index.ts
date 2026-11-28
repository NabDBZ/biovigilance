/** Sérialiseur E2B(R3) complet : canonique → XML HL7 v3 (ISO/HL7 27953-2:2011). */
import type { BatchInput, Icsr } from '../../model/index.js';
import { batchEl, serializeBatchR3, type ClinicalParts } from './batch.js';
import { serializeReactionsE } from './e.js';
import { serializeTestsF } from './f.js';
import { serializeDrugsG } from './g.js';
import { serializeNarrativeH } from './h.js';

export function clinicalR3(icsr: Icsr): ClinicalParts {
  const g = serializeDrugsG(icsr.g);
  return {
    narrative: icsr.h.narrative,
    primaryRoleSubjectOf2: [
      ...serializeReactionsE(icsr.e),
      ...serializeTestsF(icsr.f),
      ...g.subjectOf2,
    ],
    assessmentComponents: g.assessmentComponents,
    assessmentComponent1: serializeNarrativeH(icsr.h),
  };
}

/** Sérialise un lot E2B(R3). Le lot est d'abord validé contre le modèle canonique (Zod). */
export function serializeR3(batch: BatchInput): string {
  return serializeBatchR3(batch, clinicalR3);
}

export function serializeR3Element(batch: BatchInput) {
  return batchEl(batch, clinicalR3);
}
