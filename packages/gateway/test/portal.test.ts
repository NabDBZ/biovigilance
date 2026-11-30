import { describe, expect, it } from 'vitest';
import { portalCopyData, portalProfile, validateConfirmationNumber } from '../src/index.js';

describe('M6-18 — portail assisté', () => {
  it('REQ-M6-029 : le BSC est confié à qp_rsd (représentant officiel)', () => {
    expect(portalProfile('HC_OCS')).toMatchObject({
      owner: 'qp_rsd',
      officialRepresentativeOnly: true,
    });
    expect(portalProfile('AUTRE').key).toBe('generic');
  });
  it('numéro de confirmation validé', () => {
    expect(validateConfirmationNumber(' CSPS-2026/0042 ')).toEqual({
      ok: true,
      value: 'CSPS-2026/0042',
    });
    for (const bad of [undefined, '', 'ab', '<script>', '-abc1']) {
      expect(validateConfirmationNumber(bad).ok).toBe(false);
    }
  });
  it('données à copier sans PII', () => {
    const f = portalCopyData({
      reference: 'r',
      authority: 'HC_OCS',
      attachments: [{ fileName: 'a.pdf', sha256: 'x' }],
    });
    expect(f.map((x) => x.key)).toEqual(['reference', 'authority', 'attachment_1']);
  });
});
