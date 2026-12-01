/** Supprime la base jetable de la démo de bout en bout (jamais `biovigil` ni `biovigil_dev`). */
import pg from 'pg';
import { E2E_DATABASE_URL } from '../playwright.config.js';

export default async function teardown(): Promise<void> {
  const url = new URL(E2E_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^biovigil_e2e[a-z0-9_]*$/.test(name)) return;
  url.pathname = '/postgres';
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  } finally {
    await client.end();
  }
}
