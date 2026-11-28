import { ESLint } from 'eslint';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Règle « aucun texte en dur » (CLAUDE.md §2 « Langues » ; critère de fin du lot M0-10).
// Les fixtures sont lintées avec la VRAIE configuration de apps/web, comme si elles étaient
// des composants de app/ (chemin virtuel), pour prouver que `pnpm lint` échoue sur un texte en dur.
const webRoot = fileURLToPath(new URL('../..', import.meta.url));
const fixture = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), 'utf8');
const virtualPath = `${webRoot}app/[locale]/(core)/_shell/__fixture__.tsx`;

async function lint(name: string) {
  const eslint = new ESLint({ cwd: webRoot });
  const [result] = await eslint.lintText(fixture(name), { filePath: virtualPath });
  return result!;
}

describe('règle ESLint « aucun texte en dur »', () => {
  it('échoue sur un texte en dur (enfant, expression, gabarit et attributs textuels)', async () => {
    const result = await lint('hardcoded-text.tsx');
    const byRule = (ruleId: string) => result.messages.filter((m) => m.ruleId === ruleId);

    expect(result.errorCount).toBeGreaterThan(0);
    // <h1>Accueil</h1>, {'Aucune tâche…'}, {`Fermer`}
    expect(byRule('react/jsx-no-literals')).toHaveLength(3);
    // aria-label="Fermer la fenêtre", alt="Logo de Biomed"
    const attributes = byRule('biovigil-i18n/no-literal-text-attributes');
    expect(attributes).toHaveLength(2);
    expect(attributes.map((m) => m.message).join('\n')).toMatch(/aria-label[\s\S]*alt/);
  });

  it('passe quand les libellés viennent de clés i18n', async () => {
    const result = await lint('translated-text.tsx');
    expect(result.messages).toEqual([]);
  });

  it('s’applique aux composants de app/', async () => {
    const eslint = new ESLint({ cwd: webRoot });
    const config = (await eslint.calculateConfigForFile(virtualPath)) as {
      rules: Record<string, unknown>;
    };
    expect(config.rules['react/jsx-no-literals']).toBeDefined();
    expect(config.rules['biovigil-i18n/no-literal-text-attributes']).toBeDefined();
  });
});
