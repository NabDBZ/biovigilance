/**
 * Régénère `docs/validation/templates/<code>.<langue>.json` depuis {@link M7_TEMPLATES} :
 * `pnpm --filter @biovigil/api exec tsx src/m7-quality/templates/write-templates.ts`.
 *
 * @packageDocumentation
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { M7_TEMPLATES, toTiptap } from './validation-templates.js';

const dir = join(import.meta.dirname, '../../../../../docs/validation/templates');
mkdirSync(dir, { recursive: true });
for (const t of M7_TEMPLATES) {
  for (const lang of ['fr', 'en'] as const) {
    writeFileSync(
      join(dir, `${t.code}.${lang}.json`),
      JSON.stringify(toTiptap(t, lang), null, 2) + '\n',
    );
  }
}
process.stdout.write(`${M7_TEMPLATES.length * 2} gabarits écrits dans ${dir}\n`);
