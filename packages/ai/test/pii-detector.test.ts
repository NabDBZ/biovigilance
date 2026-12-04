// Heuristiques de détection des PII (QO-IA-03) : patient individuel détecté, populations non.
import { describe, expect, it } from 'vitest';
import { detectPiiKinds } from '../src/index.js';

describe('REQ-IA-004 detectPiiKinds', () => {
  it.each([
    ['A 45-year-old woman', 'age'],
    ['a 3-month-old infant', 'age'],
    ['The patient, aged 72, recovered.', 'age'],
    ['Une femme de 72 ans', 'age'],
    ['La patiente, âgée de 45 ans, a guéri.', 'age'],
    ['Age: 45', 'age'],
    ['45 y/o', 'age'],
    ['M/45 with rash', 'age'],
    // Formulations françaises d'un patient individuel (article défini, sans article, « âgé(e) »).
    ['la patiente de 45 ans', 'age'],
    ['Le patient de 45 ans a guéri.', 'age'],
    ['un patient âgé de 72 ans', 'age'],
    ['une patiente âgée de 72 ans', 'age'],
    ['une femme de 38 ans', 'age'],
    ['un homme de 60 ans', 'age'],
    ['nourrisson de 3 mois', 'age'],
    ['garçon de 12 ans', 'age'],
    ["l'enfant de 7 ans", 'age'],
    ['cette patiente de 45 ans', 'age'],
    // Sans accent
    ['un patient age de 72 ans', 'age'],
    ['une patiente agee de 72 ans', 'age'],
    ['garcon de 12 ans', 'age'],
    // Majuscules
    ['LA PATIENTE DE 45 ANS', 'age'],
    ['UN PATIENT ÂGÉ DE 72 ANS', 'age'],
    ['UNE PATIENTE AGEE DE 72 ANS', 'age'],
    ['NOURRISSON DE 3 MOIS', 'age'],
    ['GARÇON DE 12 ANS', 'age'],
    // Anglais
    ['a 7-month-old infant', 'age'],
    ['a man aged 60', 'age'],
    ['A MAN AGED 60', 'age'],
    ['60 y/o', 'age'],
    ['a 60 y.o. man', 'age'],
    ['a 60-yr-old woman', 'age'],
    ['a 60 yo male', 'age'],
    ['Patient J.D. recovered.', 'initials'],
    ['patient AB recovered.', 'initials'],
    ['Initiales : K.L.', 'initials'],
    ['reported by J.D. in 2020', 'initials'],
    ['Mr. Smith recovered', 'name_title'],
    ['Date of birth unknown', 'birth_date'],
    ['TREM 1234 5678', 'health_number'],
    ['Write to someone@example.org', 'contact'],
  ])('détecte « %s » (%s)', (text, kind) => {
    expect(detectPiiKinds(text)).toContain(kind);
  });

  it.each([
    'Use with caution in patients 65 years of age and older.',
    'Patients aged 18 to 65 years were enrolled.',
    'Patients aged 65 years and older had higher exposure.',
    'Les patients âgés de 65 ans et plus.',
    'patients de 65 ans et plus',
    'adultes de 18 à 64 ans',
    'Les patients de 65 ans et plus ont une exposition accrue.',
    'PATIENTS DE 65 ANS ET PLUS',
    'enfants de 6 à 11 ans',
    'patients agés de 18 à 64 ans',
    'patients aged 65 and over',
    'Treatment lasting 3 months was well tolerated.',
    'Une étude de 12 mois a été menée.',
    'Hepatotoxicity was reported in patients with HIV infection.',
    'Approved by the U.S. Food and Drug Administration; meets U.S.P. standards.',
    'Treatment for 2 years reduced events by 30%.',
    'CYP3A4 inhibitors increase exposure 2-fold.',
  ])('ne signale pas un texte de population : « %s »', (text) => {
    expect(detectPiiKinds(text)).toEqual([]);
  });
});
