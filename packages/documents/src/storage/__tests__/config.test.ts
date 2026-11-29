import { describe, expect, it } from 'vitest';
import { createObjectBackend, loadStorageConfig } from '../config.js';
import { LocalFsObjectBackend } from '../local-backend.js';
import { S3ObjectBackend } from '../s3-backend.js';

const KEY = 'cle-de-test-synthetique-non-secrete-0123456789';

describe('Configuration du stockage objet', () => {
  it('construit l’adaptateur S3 ; la région est obligatoire (aucune valeur par défaut)', () => {
    expect(() => loadStorageConfig({ STORAGE_DRIVER: 's3' })).toThrow(/STORAGE_S3_REGION/);
    const cfg = loadStorageConfig({
      STORAGE_DRIVER: 's3',
      STORAGE_S3_REGION: 'ca-central-1',
      STORAGE_S3_ENDPOINT: 'http://localhost:9000',
      STORAGE_S3_FORCE_PATH_STYLE: 'true',
    });
    expect(cfg.STORAGE_S3_FORCE_PATH_STYLE).toBe(true);
    expect(createObjectBackend(cfg)).toBeInstanceOf(S3ObjectBackend);
  });

  it('pilote local : clé de signature exigée ; interdit en production et en validation', () => {
    expect(() => loadStorageConfig({ STORAGE_DRIVER: 'local' })).toThrow(
      /STORAGE_LOCAL_SIGNING_KEY/,
    );
    const cfg = loadStorageConfig({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_SIGNING_KEY: KEY });
    expect(createObjectBackend(cfg)).toBeInstanceOf(LocalFsObjectBackend);
    for (const NODE_ENV of ['production', 'validation']) {
      expect(() =>
        loadStorageConfig({
          NODE_ENV,
          STORAGE_DRIVER: 'local',
          STORAGE_LOCAL_SIGNING_KEY: KEY,
          OIDC_MODE: 'entra-id',
        }),
      ).toThrow(/local interdit/);
    }
  });

  it('ne révèle jamais la valeur d’une variable invalide', () => {
    try {
      loadStorageConfig({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_SIGNING_KEY: 'secret-court' });
      expect.unreachable();
    } catch (e) {
      expect(String((e as Error).message)).not.toContain('secret-court');
    }
  });
});
