import { describe, expect, it } from 'vitest';
import { baseEnvSchema, ConfigError, loadConfig } from '../src/index.js';

describe('@biovigil/config', () => {
  it('charge une configuration valide avec valeurs par défaut', () => {
    const cfg = loadConfig(baseEnvSchema, { DATABASE_URL: 'postgresql://u:p@localhost:5432/db' });
    expect(cfg.NODE_ENV).toBe('development');
    expect(cfg.APP_TIMEZONE_DISPLAY).toBe('America/Toronto');
  });

  it("ne révèle pas la valeur d'un secret invalide", () => {
    try {
      loadConfig(baseEnvSchema, { DATABASE_URL: 'pas-une-url-secret-xyz' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as Error).message).toContain('DATABASE_URL');
      expect((e as Error).message).not.toContain('secret-xyz');
    }
  });

  it('refuse le bouchon OIDC en production', () => {
    expect(() =>
      loadConfig(baseEnvSchema, {
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        NODE_ENV: 'production',
        OIDC_MODE: 'dev-stub',
      }),
    ).toThrow(ConfigError);
  });
});
