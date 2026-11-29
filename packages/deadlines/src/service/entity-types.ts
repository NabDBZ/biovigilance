/**
 * Type d'entité audité par le service et le cycle des échéances (`m0:deadline`), à déclarer dans
 * le manifeste de M0 (API et travailleur). Aucune PII : règles, dates, références et
 * justifications de dérogation. Classe de conservation provisoire `CORE_RECORDS` (même valeur
 * prudente que les référentiels, en attendant la classe propre aux échéances).
 *
 * Les jours fériés et leurs demandes de changement (`holiday_calendar_day`,
 * `config_change_request`) sont déclarés par les référentiels de M0.
 *
 * @packageDocumentation
 */
import type { EntityTypeDef, UUID } from '@biovigil/contracts';

/** Type d'entité d'une échéance. */
export const DEADLINE_ENTITY_TYPE = 'deadline';

/** Types d'entités des échéances. */
export const DEADLINE_ENTITY_TYPES: readonly EntityTypeDef[] = [
  {
    module: 'm0',
    type: DEADLINE_ENTITY_TYPE,
    labelKey: 'entities.m0.deadline',
    regulated: true,
    piiPaths: [],
    retentionClass: 'CORE_RECORDS',
    urlPath: (id: UUID) => `/deadlines/${id}`,
    searchable: false,
  },
];
