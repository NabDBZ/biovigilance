import base from '@biovigil/config-eslint';
import { noHardcodedText } from '@biovigil/i18n/eslint';
import globals from 'globals';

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
  { files: ['src/editor/**/*.{ts,tsx}'], languageOptions: { globals: { ...globals.browser } } },
  // Aucun texte en dur dans les composants de l'éditeur : libellés fournis par l'appelant (i18n).
  ...noHardcodedText({ files: ['src/**/*.tsx'] }),
];
