import base from '@biovigil/config-eslint';

export default [
  ...base,
  {
    // Convention Nest : un module est une classe décorée, sans membre d'instance.
    files: ['src/**/*.ts', 'test/**/*.ts', 'tests/**/*.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': 'off' },
  },
];
