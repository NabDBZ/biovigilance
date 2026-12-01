import base from '@biovigil/config-eslint';

export default [
  ...base,
  {
    // La suite de contrat est du code de test (exécutée par Vitest chez les consommateurs).
    files: ['contract-tests/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // Convention Nest : un module est une classe décorée, sans membre d'instance.
    files: ['src/core/nest.ts', 'src/**/nest.test.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': 'off' },
  },
];
