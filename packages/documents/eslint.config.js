import base from '@biovigil/config-eslint';

export default [
  ...base,
  {
    // Convention Nest : un module est une classe décorée, sans membre d'instance.
    files: ['src/storage/nest/**/*.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': 'off' },
  },
  {
    // Outils de test (hors fichiers *.test.ts).
    files: ['src/**/__tests__/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
];
