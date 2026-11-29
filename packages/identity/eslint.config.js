import base from '@biovigil/config-eslint';

export default [
  ...base,
  {
    // Convention Nest : un module de test est une classe décorée, sans membre d'instance.
    files: ['src/**/*.test.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': 'off' },
  },
];
