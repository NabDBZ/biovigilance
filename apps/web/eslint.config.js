import base from '@biovigil/config-eslint';
import { noHardcodedText } from '@biovigil/i18n/eslint';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/** Fichiers d'interface soumis à la règle « aucun texte en dur » (CLAUDE.md §2 « Langues »). */
export const UI_FILES = ['app/**/*.tsx', 'components/**/*.tsx'];

export default [
  {
    ignores: [
      '.next/**',
      'next-env.d.ts',
      'playwright-report/**',
      'test-results/**',
      // Fichier volontairement fautif, linté par tests/unit/no-hardcoded-text.test.ts.
      'tests/fixtures/**',
    ],
  },
  ...base,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    plugins: { '@next/next': nextPlugin, 'react-hooks': reactHooks },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      // App Router uniquement (pas de répertoire pages/).
      '@next/next/no-html-link-for-pages': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  ...noHardcodedText({ files: UI_FILES }),
];
