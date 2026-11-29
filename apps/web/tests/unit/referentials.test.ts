import { describe, expect, it } from 'vitest';
import {
  REFERENTIAL_FIELDS,
  dataToForm,
  formToData,
  maskPii,
  titleOf,
} from '../../app/[locale]/(core)/referentials/_lib/referentials-api';

describe('référentiels (E13)', () => {
  it('formulaire ↔ données : vides retirés, champs inchangés et lecture seule exclus en édition', () => {
    const fields = REFERENTIAL_FIELDS.presentation;
    const original = { id: 'x', productId: 'p', strength: '10 mg', dinStatus: 'pending' };
    const values = dataToForm(fields, original);
    expect(values.strength).toBe('10 mg');
    expect(formToData(fields, { ...values, strength: '20 mg' }, original)).toEqual({
      strength: '20 mg',
    });
    expect(
      formToData(REFERENTIAL_FIELDS.product, {
        brandName: 'A',
        sterile: 'true',
        storageCondition: ' ',
      }),
    ).toEqual({
      brandName: 'A',
      sterile: true,
    });
  });

  it('renseignements personnels masqués et titre', () => {
    expect(maskPii('Camille Exemple')).toBe('C••• E•••');
    expect(titleOf('substance', { id: '1', innFr: 'méthylphénidate' })).toBe('méthylphénidate');
  });
});
