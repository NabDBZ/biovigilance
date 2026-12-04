// Heuristiques de détection des PII (QO-IA-03) : patient individuel détecté, populations non.
import { describe, expect, it } from 'vitest';
import { detectPiiKinds } from '../src/index.js';

describe('detectPiiKinds', () => {
  it.each([
    ['A 45-year-old woman', 'age'],
    ['a 3-month-old infant', 'age'],
    ['The patient, aged 72, recovered.', 'age'],
    ['Une femme de 72 ans', 'age'],
    ['La patiente, âgée de 45 ans, a guéri.', 'age'],
    ['Age: 45', 'age'],
    ['45 y/o', 'age'],
    ['M/45 with rash', 'age'],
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
    'Hepatotoxicity was reported in patients with HIV infection.',
    'Approved by the U.S. Food and Drug Administration; meets U.S.P. standards.',
    'Treatment for 2 years reduced events by 30%.',
    'CYP3A4 inhibitors increase exposure 2-fold.',
  ])('ne signale pas un texte de population : « %s »', (text) => {
    expect(detectPiiKinds(text)).toEqual([]);
  });
});
