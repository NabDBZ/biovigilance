import { describe, expect, it } from 'vitest';
import { M6ApiError } from '../../app/[locale]/(submissions)/_lib/api-client';
import {
  UNCONFIGURED_PROFILE,
  isProfileNotConfigured,
} from '../../app/[locale]/(submissions)/_lib/profile';

// Écran « Profil et contacts » de M6 : profil absent = état « non configuré », pas une erreur.
describe('profil de l’entreprise non configuré', () => {
  it('COMPANY_PROFILE_NOT_FOUND est un état, les autres erreurs restent des erreurs', () => {
    expect(isProfileNotConfigured(new M6ApiError('COMPANY_PROFILE_NOT_FOUND', 404))).toBe(true);
    expect(isProfileNotConfigured(new M6ApiError('FORBIDDEN', 403))).toBe(false);
    expect(isProfileNotConfigured(new M6ApiError('NETWORK', 0))).toBe(false);
    expect(isProfileNotConfigured(undefined)).toBe(false);
  });

  it('profil vide : aucun numéro ni contact inventé', () => {
    expect(UNCONFIGURED_PROFILE).toEqual({ contacts: [] });
  });
});
