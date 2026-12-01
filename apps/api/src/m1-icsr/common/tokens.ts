/**
 * Jetons d'injection Nest de M1 et options du module.
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';

/** Jetons d'injection de M1. */
export const M1_TOKENS = {
  platform: 'biovigil:m1:Platform',
  repository: 'biovigil:m1:Repository',
  numbers: 'biovigil:m1:NumberAllocator',
  flags: 'biovigil:m1:Flags',
  codec: 'biovigil:m1:PiiCodec',
  options: 'biovigil:m1:Options',
  intakes: 'biovigil:m1:IntakeService',
  cases: 'biovigil:m1:CaseService',
  rsi: 'biovigil:m1:RsiService',
  triage: 'biovigil:m1:TriageService',
  deadlines: 'biovigil:m1:DeadlineScheduler',
} as const;

/** Options de configuration de M1. */
export interface M1ModuleOptions {
  /** Organisation Biomed (partie qui prend connaissance par défaut). */
  biomedOrganizationId: UUID;
}
