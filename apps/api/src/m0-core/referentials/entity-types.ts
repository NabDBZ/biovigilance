/**
 * Types d'entités des référentiels (lot M0-42), à déclarer dans le manifeste de M0 (même forme
 * que `IDENTITY_ENTITY_TYPES`). Tous sont réglementés : motif obligatoire en modification et en
 * suppression logique, jamais de suppression physique. Le nom et le courriel professionnel d'une
 * personne sont des renseignements personnels : chiffrés dans la piste d'audit et exclus des
 * journaux. Classe de conservation provisoire `CORE_RECORDS` (aucune classe propre aux
 * référentiels au registre : question ouverte QO-M0-42-03).
 *
 * @packageDocumentation
 */
import type { EntityTypeDef, UUID } from '@biovigil/contracts';

const def = (
  type: string,
  url: (id: UUID) => string,
  piiPaths: string[] = [],
  retentionClass = 'CORE_RECORDS',
): EntityTypeDef => ({
  module: 'm0',
  type,
  labelKey: `entities.m0.${type}`,
  regulated: true,
  piiPaths,
  retentionClass,
  urlPath: url,
  searchable: false,
});

/** Types d'entités des référentiels et des données qui leur sont rattachées. */
export const REFERENTIAL_ENTITY_TYPES: readonly EntityTypeDef[] = [
  def('product', (id) => `/referentials/products/${id}`),
  def('presentation', (id) => `/referentials/presentations/${id}`),
  def('substance', (id) => `/referentials/substances/${id}`),
  def('organization', (id) => `/referentials/organizations/${id}`),
  def('partner', (id) => `/referentials/partners/${id}`),
  def('partner_agreement', (id) => `/referentials/partner-agreements/${id}`),
  def('person', (id) => `/referentials/persons/${id}`, ['fullName', 'workEmail']),
  def('person_regulatory_role', (id) => `/referentials/designations/${id}`),
  def('authorization', (id) => `/referentials/authorizations/${id}`),
  def('holiday_calendar_day', (id) => `/admin/holidays/${id}`),
  def('config_change_request', (id) => `/admin/config/${id}`),
  def('data_transfer_authorization', (id) => `/admin/transfer-authorizations/${id}`),
];
