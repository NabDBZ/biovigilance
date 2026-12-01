/**
 * Génère `matrice-consolidee.md` à partir de `docs/validation/traceability/matrix.json` (produit par
 * `pnpm --filter @biovigil/tools-traceability generate`). Ne modifie pas la matrice.
 * Usage : node generer-matrice-consolidee.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = new URL('./', import.meta.url);
const m = JSON.parse(readFileSync(new URL('../traceability/matrix.json', dir), 'utf8'));
const reqs = m.requirements;
const modules = Object.keys(m.byModule);
const rows = modules.map((k) => {
  const st = m.byModule[k];
  return {
    k: k.toUpperCase(),
    total: st.reqTotal,
    conf: st.confirmed,
    toConf: st.toConfirm,
    covered: st.confirmedWithAnyTest,
    exec: st.confirmedWithExecutableTest,
    orphan: reqs
      .filter((x) => x.module === k && x.status === 'confirmed' && x.coverage !== 'covered')
      .map((x) => x.code),
  };
});
const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
const orphans = rows.flatMap((r) => r.orphan);
const lines = [
  '# Matrice de traçabilité consolidée (INT-04)',
  '',
  '> Générée par `generer-matrice-consolidee.mjs` à partir de `docs/validation/traceability/matrix.json`',
  '> (source : `tools/traceability`). Ne pas modifier à la main. La matrice complète, avec les tests par REQ,',
  '> reste `docs/validation/matrice.md`, `matrix.csv` et `matrix.json`.',
  '',
  `- Tests citant au moins un REQ : ${m.tests.length}.`,
  `- REQ du périmètre : ${sum((r) => r.total)} (confirmés ${sum((r) => r.conf)}, à confirmer ${sum((r) => r.toConf)}).`,
  `- REQ confirmés couverts : ${sum((r) => r.covered)} / ${sum((r) => r.conf)} ; avec test exécutable : ${sum((r) => r.exec)} / ${sum((r) => r.conf)}.`,
  `- REQ confirmés orphelins : ${orphans.length === 0 ? 'aucun' : orphans.join(', ')}.`,
  '- Dérogations transitoires : 0 (`docs/validation/traceability/derogations.json` vide).',
  '',
  '| Module | REQ | Confirmés | À confirmer | Confirmés couverts | Confirmés avec test exécutable |',
  '| --- | --- | --- | --- | --- | --- |',
  ...rows.map((r) => `| ${r.k} | ${r.total} | ${r.conf} | ${r.toConf} | ${r.covered} | ${r.exec} |`),
  '',
  '## REQ « à confirmer » (hors barrière)',
  '',
  ...modules.map((k) => {
    const ids = reqs
      .filter((x) => x.module === k && x.status === 'to_confirm')
      .map((x) => x.code ?? x.id);
    return `- ${k.toUpperCase()} : ${ids.length ? ids.join(', ') : 'aucun'}`;
  }),
  '',
];
writeFileSync(fileURLToPath(new URL('matrice-consolidee.md', dir)), lines.join('\n'));
console.log(lines.slice(6, 11).join('\n'));
