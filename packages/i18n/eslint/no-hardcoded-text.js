// Règle ESLint « aucun texte en dur » de BioVigil (CLAUDE.md §2 « Langues », lot M0-10).
//
// Tout libellé visible ou lu par une technologie d'assistance passe par une clé i18n
// (`useTranslations` / `getTranslations` de next-intl). Deux contrôles :
//  1. `react/jsx-no-literals` (noStrings) : aucun texte littéral comme enfant JSX,
//     ni `{'texte'}`, ni gabarit `{`texte`}` ;
//  2. `biovigil-i18n/no-literal-text-attributes` : aucun littéral dans les attributs
//     textuels (aria-label, alt, title, placeholder…), que la règle 1 ignore
//     (elle laisse passer `className="…"`, `href="…"`, etc.).
//
// Usage dans un eslint.config.js (flat config) :
//   import { noHardcodedText } from '@biovigil/i18n/eslint';
//   export default [...base, ...noHardcodedText({ files: ['**/*.tsx'] })];
import react from 'eslint-plugin-react';

/** Attributs dont la valeur est un texte présenté à l'utilisateur. */
export const TEXT_ATTRIBUTES = [
  'alt',
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'label',
  'placeholder',
  'title',
];

/**
 * Chaînes non traduisibles tolérées comme enfants JSX (ponctuation et symboles).
 * Ne jamais y ajouter un mot : utiliser une clé i18n.
 */
export const ALLOWED_STRINGS = ['·', '—', '–', '/', '|', ':', '(', ')', '*', '•', '→', '←', '×'];

/** Vrai si le texte ne contient aucune lettre (ex. « · », « 42 » ou une espace). */
function hasNoLetter(text) {
  return !/\p{L}/u.test(text);
}

const noLiteralTextAttributes = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Interdit un texte littéral dans un attribut JSX textuel (aria-label, alt, title, placeholder…) : utiliser une clé i18n.',
    },
    schema: [],
    messages: {
      literal:
        "Texte en dur dans l'attribut « {{name}} » : utiliser une clé i18n (CLAUDE.md §2 « Langues »).",
    },
  },
  create(context) {
    const report = (node, name) => context.report({ node, messageId: 'literal', data: { name } });
    return {
      JSXAttribute(node) {
        const name =
          node.name.type === 'JSXNamespacedName'
            ? `${node.name.namespace.name}:${node.name.name.name}`
            : node.name.name;
        if (!TEXT_ATTRIBUTES.includes(name) || !node.value) return;
        const value = node.value;
        if (value.type === 'Literal' && typeof value.value === 'string') {
          if (!hasNoLetter(value.value)) report(node, name);
          return;
        }
        if (value.type === 'JSXExpressionContainer') {
          const expr = value.expression;
          if (expr.type === 'Literal' && typeof expr.value === 'string' && !hasNoLetter(expr.value))
            report(node, name);
          if (
            expr.type === 'TemplateLiteral' &&
            expr.quasis.some((q) => !hasNoLetter(q.value.cooked ?? ''))
          )
            report(node, name);
        }
      },
    };
  },
};

export const plugin = {
  meta: { name: 'biovigil-i18n', version: '0.1.0' },
  rules: { 'no-literal-text-attributes': noLiteralTextAttributes },
};

/**
 * Configuration flat ESLint de la règle « aucun texte en dur ».
 * @param {{ files?: string[], ignores?: string[] }} [options]
 */
export function noHardcodedText(options = {}) {
  const files = options.files ?? ['**/*.tsx', '**/*.jsx'];
  return [
    {
      files,
      ...(options.ignores ? { ignores: options.ignores } : {}),
      plugins: { react, 'biovigil-i18n': plugin },
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      rules: {
        'react/jsx-no-literals': [
          'error',
          { noStrings: true, ignoreProps: true, allowedStrings: ALLOWED_STRINGS },
        ],
        'biovigil-i18n/no-literal-text-attributes': 'error',
      },
    },
  ];
}

export default noHardcodedText;
