// Outils des tests d'acceptation de M3 (données synthétiques ; banc d'essai de M3-03).
export * from '../../../src/m3-literature/test-support/helpers.js';
export * from '../../../src/m3-literature/test-support/setup.js';

/** Code et clé i18n d'une erreur attendue. */
export async function errorOf(p: Promise<unknown>): Promise<{ code?: string; key?: string }> {
  try {
    await p;
  } catch (e) {
    const err = e as { code?: string; i18nKey?: string };
    return {
      ...(err.code ? { code: err.code } : {}),
      ...(err.i18nKey ? { key: err.i18nKey } : {}),
    };
  }
  throw new Error('rejet attendu');
}
