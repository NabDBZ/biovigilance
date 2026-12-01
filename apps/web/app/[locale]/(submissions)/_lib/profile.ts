/**
 * Profil de l'entreprise de M6 : un profil absent (`COMPANY_PROFILE_NOT_FOUND`, 404) n'est pas
 * une erreur mais un état « non configuré » ; l'écran invite à le compléter les rôles qui
 * détiennent `m6.profile.manage` (la création se fait par `PUT /company-profile`).
 *
 * @packageDocumentation
 */
import { M6ApiError, type M6Profile } from './api-client';

/** Permission de création et de modification du profil. */
export const PROFILE_MANAGE_PERMISSION = 'm6.profile.manage';

/** Vrai si l'erreur signale seulement un profil pas encore créé. */
export function isProfileNotConfigured(error: unknown): boolean {
  return error instanceof M6ApiError && error.code === 'COMPANY_PROFILE_NOT_FOUND';
}

/** Profil vide affiché tant que le profil n'est pas configuré (aucun contact, aucun numéro). */
export const UNCONFIGURED_PROFILE: Pick<M6Profile, 'hcCompanyId' | 'repCoLastSentAt' | 'contacts'> =
  { contacts: [] };
