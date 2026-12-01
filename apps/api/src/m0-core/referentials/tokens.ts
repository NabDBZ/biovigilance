import { CORE_SERVICE_TOKENS } from '../core.module/tokens.js';

/** Jeton d'injection du service des référentiels (même valeur que `CORE_SERVICE_TOKENS`). */
export const REFERENTIAL_SERVICE = CORE_SERVICE_TOKENS.referentials;

/** Jeton d'injection du service des jours fériés. */
export const HOLIDAY_SERVICE = 'biovigil:HolidayCalendarService';

/** Jeton d'injection du service des autorisations de communication hors Québec. */
export const TRANSFER_AUTHORIZATION_SERVICE = 'biovigil:TransferAuthorizationService';
