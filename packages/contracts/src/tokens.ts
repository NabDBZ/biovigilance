/**
 * Jetons d'injection (Nest ou autre conteneur) des services transverses de M0 (demandes
 * `2026-11-28-m0-jetons-injection`, `2026-11-28-m0-taches-referentiels-api` §1 et
 * `2026-11-29-m1-domaine` §5 ; contrats 0.3.0).
 *
 * L'API (`apps/api`), les modules M1 à M7 et `CoreTestingModule` (`@biovigil/testing/nest`)
 * injectent les mêmes services sous ces jetons. Ce sont des **chaînes** (et non des `Symbol`) :
 * elles restent égales entre copies du paquet et ne dépendent pas de Nest.
 *
 * @packageDocumentation
 */

/** Jetons d'injection des services transverses de M0. */
export const CORE_SERVICE_TOKENS = {
  /** `AuditService`. */
  audit: 'biovigil:AuditService',
  /** `EventBus`. */
  events: 'biovigil:EventBus',
  /** `AuthzService`. */
  authz: 'biovigil:AuthzService',
  /** `ObjectStore`. */
  storage: 'biovigil:ObjectStore',
  /** `PiiCrypto`. */
  pii: 'biovigil:PiiCrypto',
  /** `TransferGuard`. */
  transferGuard: 'biovigil:TransferGuard',
  /** `SettingsService`. */
  settings: 'biovigil:SettingsService',
  /** `ReferentialService`. */
  referentials: 'biovigil:ReferentialService',
  /** `DocumentService`. */
  documents: 'biovigil:DocumentService',
  /** `ExportService`. */
  exports: 'biovigil:ExportService',
  /** `ImportService`. */
  imports: 'biovigil:ImportService',
  /** `EsignService`. */
  esign: 'biovigil:EsignService',
  /** `DeadlineService`. */
  deadlines: 'biovigil:DeadlineService',
  /** `TaskService`. */
  tasks: 'biovigil:TaskService',
  /** `SearchRecordService` (trace des recherches réglementaires, DC-M3-03). */
  searchRecords: 'biovigil:SearchRecordService',
  /** `SearchService`. */
  search: 'biovigil:SearchService',
  /** `NotificationService`. */
  notifications: 'biovigil:NotificationService',
  /** `Clock` (horloge injectable ; `FakeClock` dans les tests). */
  clock: 'biovigil:Clock',
  /**
   * Exécuteur de transactions de la plateforme (ouvre `ctx.tx`). Le jeton est publié ; son
   * interface reste locale aux modules en attendant un contrat (`2026-11-29-m1-domaine` §5).
   */
  transactions: 'biovigil:TransactionRunner',
} as const;

/** Nom d'un service transverse injectable. */
export type CoreServiceTokenName = keyof typeof CORE_SERVICE_TOKENS;
/** Valeur d'un jeton d'injection de M0. */
export type CoreServiceToken = (typeof CORE_SERVICE_TOKENS)[CoreServiceTokenName];
