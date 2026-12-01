// Configuration ESLint partagée de BioVigil (CLAUDE.md §3).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

/** Règles communes à tous les paquets TypeScript. */
export const base = tseslint.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/coverage/**', '**/node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      // Aucune journalisation directe : passer par le journal structuré sans PII.
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='deleteMany']",
          message:
            'Aucune suppression physique : utiliser la suppression logique auditée (CLAUDE.md §2).',
        },
      ],
    },
  },
  {
    files: ['**/*.test.ts', '**/test/**', '**/*.spec.ts'],
    rules: { 'no-console': 'off', '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);

export default base;
