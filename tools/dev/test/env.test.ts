import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEV_BIOMED_ORGANIZATION_ID,
  DEV_FACILITY_LICENCE_ID,
  DEV_PORTS,
  buildDevEnv,
  devPorts,
  disabledIntegrations,
  loadOrCreateSecrets,
  resolveDevDataDir,
  saveSecrets,
} from '../src/env.js';

describe('dossier des données locales (base de démo partagée)', () => {
  it('suit l’extraction principale depuis un arbre de travail git', () => {
    expect(
      resolveDevDataDir({
        repoRoot: '/r/.claude/worktrees/x',
        gitCommonDir: '/r/.git',
      }),
    ).toBe(path.join('/r', 'tools/dev/.data'));
  });
  it('reste dans l’extraction hors git ou si le dossier commun est inattendu', () => {
    expect(resolveDevDataDir({ repoRoot: '/r', gitCommonDir: null })).toBe(
      path.join('/r', 'tools/dev/.data'),
    );
    expect(resolveDevDataDir({ repoRoot: '/r', gitCommonDir: 'relatif/.git' })).toBe(
      path.join('/r', 'tools/dev/.data'),
    );
  });
  it('DEV_DATA_DIR l’emporte', () => {
    expect(
      resolveDevDataDir({ repoRoot: '/r', gitCommonDir: '/m/.git', env: { DEV_DATA_DIR: '/d' } }),
    ).toBe('/d');
  });
});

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

  it('ports propres par variables ; valeurs invalides ignorées', () => {
    expect(devPorts({})).toEqual(DEV_PORTS);
    expect(
      devPorts({
        DEV_API_PORT: '3601',
        DEV_WEB_PORT: '3600',
        DEV_ISSUER_PORT: 'x',
        DEV_SIM_PORT: '0',
      }),
    ).toEqual({ api: 3601, web: 3600, issuer: DEV_PORTS.issuer, sim: DEV_PORTS.sim });
  });

  it('modules : licence RSD synthétique, bac à sable M6 vers le simulateur local', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'biovigil-devenv-'));
    const ports = devPorts({ DEV_API_PORT: '3601', DEV_SIM_PORT: '3602' });
    const env = buildDevEnv({ dataDir: dir, secrets: loadOrCreateSecrets(dir), ports });
    expect(env.API_PORT).toBe('3601');
    expect(env.M4_DEFAULT_FACILITY_LICENCE_ID).toBe(DEV_FACILITY_LICENCE_ID);
    expect(env.M6_ORGANIZATION_ID).toBe(DEV_BIOMED_ORGANIZATION_ID);
    expect(env.M6_SANDBOX_CVP_URL).toBe('http://127.0.0.1:3602/cvp/as2');
    expect(env.M6_SANDBOX_AS2_CERT).toBe(path.join(dir, 'as2', 'biovigil.cert.pem'));
  });

  it('jetons des comptes de service enregistrés dans secrets.json (0600)', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'biovigil-devenv-'));
    const s = loadOrCreateSecrets(dir);
    saveSecrets(dir, { ...s, serviceTokens: { svc_m2_safety: 'dev-stub.x' } });
    expect(loadOrCreateSecrets(dir).serviceTokens).toEqual({ svc_m2_safety: 'dev-stub.x' });
    expect((await stat(path.join(dir, 'secrets.json'))).mode & 0o777).toBe(0o600);
  });

  it('liste les intégrations externes désactivées (PubMed activable)', () => {
    const off = disabledIntegrations({});
    expect(off.some((i) => i.startsWith('PubMed'))).toBe(true);
    expect(off.some((i) => i.startsWith('Microsoft Graph'))).toBe(true);
    const on = disabledIntegrations({ M3_PUBMED_ENABLED: 'true', HC_ICH_XSD_ENTRY: '/x.xsd' });
    expect(on.some((i) => i.startsWith('PubMed') || i.startsWith('XSD'))).toBe(false);
  });
});
