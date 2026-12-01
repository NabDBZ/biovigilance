/** Supprime la base jetable du test de fumée (jamais `biovigil` ni `biovigil_dev`). */
import pg from 'pg';
import { SMOKE_DATABASE_URL } from './playwright.config.js';

export default async function teardown(): Promise<void> {
  if (process.env.SMOKE_KEEP_DB === '1') return;
  const url = new URL(SMOKE_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^biovigil_e2e_smoke[a-z0-9_]*$/.test(name)) return;
  url.pathname = '/postgres';
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  } finally {
    await client.end();
  }
}
