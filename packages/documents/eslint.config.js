import base from '@biovigil/config-eslint';
import { noHardcodedText } from '@biovigil/i18n/eslint';
import globals from 'globals';

export default [
  ...base,
  { files: ['src/editor/**/*.{ts,tsx}'], languageOptions: { globals: { ...globals.browser } } },
  // Aucun texte en dur dans les composants de l'éditeur : libellés fournis par l'appelant (i18n).
  ...noHardcodedText({ files: ['src/**/*.tsx'] }),
];
