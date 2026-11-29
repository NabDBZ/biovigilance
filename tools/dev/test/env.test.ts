import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEV_PORTS, buildDevEnv, loadOrCreateSecrets } from '../src/env.js';

describe('environnement de pnpm dev:all', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('génère une fois les clés locales (fichier 0600) puis les relit', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'biovigil-devenv-'));
    const a = loadOrCreateSecrets(dir);
    const b = loadOrCreateSecrets(dir);
    expect(b).toEqual(a);
    expect(Buffer.from(a.kek, 'base64')).toHaveLength(32);
    expect(a.authEventHmacKey.length).toBeGreaterThanOrEqual(32);
    expect((await stat(path.join(dir, 'secrets.json'))).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(path.join(dir, 'secrets.json'), 'utf8'))).toEqual(a);
  });

  it('valeurs de développement cohérentes ; l’environnement existant l’emporte', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'biovigil-devenv-'));
    const env = buildDevEnv(
      { dataDir: dir, secrets: loadOrCreateSecrets(dir) },
      { DATABASE_URL: 'postgresql://x:y@localhost:5432/biovigil_e2e' },
    );
    expect(env.DATABASE_URL).toBe('postgresql://x:y@localhost:5432/biovigil_e2e');
    expect(env.NODE_ENV).toBe('development');
    expect(env.DEV_OIDC_ISSUER_URL).toBe(`http://127.0.0.1:${DEV_PORTS.issuer}`);
    expect(env.NEXT_PUBLIC_API_BASE_URL).toBe(`http://localhost:${DEV_PORTS.api}`);
    expect(env.ESIGN_REAUTH_REDIRECT_URI).toBe(
      `http://localhost:${DEV_PORTS.web}/fr/documents/sign/callback`,
    );
    expect(env.STORAGE_LOCAL_ROOT).toBe(path.join(dir, 'object-store'));
    expect(env.PII_LOCAL_KEKS?.startsWith('kek-dev:')).toBe(true);
  });
});
