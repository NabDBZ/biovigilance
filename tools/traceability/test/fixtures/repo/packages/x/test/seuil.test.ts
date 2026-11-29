import { describe, expect, test } from 'vitest';

describe.skipIf(!process.env.X)('seuil (REQ-M4-013)', () => {
  test.each([1, 2])("REQ-M4-013 : seuil d'une perte %s", (n) => {
    expect(n).toBeGreaterThan(0);
  });
  test('sans exigence', () => {
    expect(true).toBe(true);
  });
});
