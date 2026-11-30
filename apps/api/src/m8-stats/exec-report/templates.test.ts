// REQ-M8-009 : gabarits TPL-M8-SNAPSHOT et TPL-M8-EXEC-MONTHLY, FR et EN, même structure.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = (sub: string, file: string) =>
  new URL(`../../../../../packages/documents/templates/m8/${sub}/${file}`, import.meta.url);

interface Node {
  type: string;
  attrs?: { key?: string };
  content?: Node[];
}
const keys = (n: Node): string[] => [
  ...(n.type === 'mergeField' && n.attrs?.key ? [n.attrs.key] : []),
  ...(n.content ?? []).flatMap(keys),
];

describe('gabarits de M8', () => {
  for (const [sub, code] of [
    ['snapshot', 'TPL-M8-SNAPSHOT'],
    ['exec-monthly', 'TPL-M8-EXEC-MONTHLY'],
  ] as const) {
    it(`${code} : FR et EN avec les mêmes champs de fusion`, () => {
      const fr = JSON.parse(readFileSync(dir(sub, `${code}.fr.json`), 'utf8')) as {
        code: string;
        language: string;
        version: string;
        content: Node;
      };
      const en = JSON.parse(readFileSync(dir(sub, `${code}.en.json`), 'utf8')) as typeof fr;
      expect([fr.code, fr.language, fr.version]).toEqual([code, 'fr', '1.0']);
      expect([en.code, en.language]).toEqual([code, 'en']);
      expect(keys(fr.content)).toEqual(keys(en.content));
      expect(keys(fr.content).length).toBeGreaterThan(3);
    });
  }
});
