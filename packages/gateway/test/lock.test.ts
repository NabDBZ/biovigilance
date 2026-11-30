// M6-11 — verrouillage du paquet signé (REQ-M6-036, REQ-M6-037).
import { describe, expect, it } from 'vitest';
import {
  canonicalize,
  sealManifest,
  signBlock,
  verifyAgainstManifest,
  wormRetainUntil,
} from '../src/lock/index.js';

describe('verrouillage', () => {
  it('@REQ-M6-036 conservation WORM de 25 ans', () => {
    expect(wormRetainUntil(new Date('2026-12-04T15:00:00Z'))).toBe('2051-12-04T00:00:00.000Z');
  });

  it('@REQ-M6-037 sceau stable (ordre des clés indifférent) et vérification des fichiers', () => {
    expect(sealManifest({ b: 1, a: [1, { d: 2, c: undefined }] })).toBe(
      sealManifest({ a: [1, { d: 2 }], b: 1 }),
    );
    expect(canonicalize({ b: 1, a: 'x' })).toBe('{"a":"x","b":1}');
    const files = [
      { path: 'p1/a.pdf', sha256: 'aa' },
      { path: 'p1/b.pdf', sha256: 'bb' },
    ];
    expect(
      verifyAgainstManifest(
        files,
        new Map([
          ['p1/a.pdf', 'aa'],
          ['p1/b.pdf', 'bb'],
        ]),
      ).ok,
    ).toBe(true);
    const diff = verifyAgainstManifest(
      files,
      new Map([
        ['p1/a.pdf', 'xx'],
        ['p1/c.pdf', 'cc'],
      ]),
    );
    expect(diff).toEqual({
      ok: false,
      missing: ['p1/b.pdf'],
      altered: ['p1/a.pdf'],
      unexpected: ['p1/c.pdf'],
    });
  });

  it('@REQ-M6-037 signabilité : erreurs, avertissements non acceptés, non validé', () => {
    const base = { status: 'validated', validationRuns: 2, errors: 0, unacceptedWarnings: 0 };
    expect(signBlock(base)).toBeUndefined();
    expect(signBlock({ ...base, errors: 1 })).toBe('VALIDATION_ERRORS_PENDING');
    expect(signBlock({ ...base, unacceptedWarnings: 1 })).toBe('WARNINGS_NOT_ACCEPTED');
    expect(signBlock({ ...base, status: 'assembled' })).toBe('NOT_VALIDATED');
    expect(signBlock({ ...base, validationRuns: 0 })).toBe('NOT_VALIDATED');
  });
});
