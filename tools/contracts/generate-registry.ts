/**
 * `pnpm --filter @biovigil/tools-contracts gen:registry` : régénère le registre des RULE_CODE et
 * des événements de `packages/contracts/src/registry/` depuis `04_registres_transverses.md`.
 */
import { writeFile } from 'node:fs/promises';
import {
  EVENT_PREFIXES_FILE,
  RULE_CODES_FILE,
  generateRegistry,
  readRegistryMarkdown,
} from './src/generate.js';

const generated = await generateRegistry(await readRegistryMarkdown());
await writeFile(RULE_CODES_FILE, generated.ruleCodes, 'utf8');
await writeFile(EVENT_PREFIXES_FILE, generated.eventPrefixes, 'utf8');
process.stdout.write(`Registre régénéré :\n  ${RULE_CODES_FILE}\n  ${EVENT_PREFIXES_FILE}\n`);
