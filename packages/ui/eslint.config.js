import base from '@biovigil/config-eslint';
import { noHardcodedText } from '@biovigil/i18n/eslint';
import globals from 'globals';

export default [
  ...base,
  { files: ['src/**/*.{ts,tsx}'], languageOptions: { globals: { ...globals.browser } } },
  // Aucun texte en dur : les libellés sont fournis par l'appelant (clés i18n).
  ...noHardcodedText({ files: ['src/**/*.tsx'] }),
];
