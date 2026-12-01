/**
 * Configuration, bouchon OIDC et chargement des manifestes (lot M0-09).
 */
import { describe, expect, it } from 'vitest';
import { ConfigError } from '@biovigil/config';
import { z } from 'zod';
import { defineEvent, type BiovigilModuleManifest, type UUID } from '@biovigil/contracts';
import { createApiApplication } from '../src/app.module.js';
import {
  DevOidcStubAuthenticator,
  createAuthenticator,
  devStubToken,
} from '../src/m0-core/context/authenticator.js';
import { packageVersion } from '../src/m0-core/context/app-info.js';
import { codeForStatus, normalizeError } from '../src/m0-core/errors/biovigil-exception.filter.js';
import { configHash, loadApiConfig } from '../src/m0-core/core.module/index.js';
import {
  ManifestRegistry,
  ManifestValidationError,
  satisfiesRange,
  validateManifest,
} from '../src/m0-core/manifest-loader/index.js';
import { RbacAuthzService } from '../src/m0-core/guards/index.js';
import { syntheticManifest } from './fixtures/synthetic.module.js';

const base = {
  DATABASE_URL: 'postgresql://synthetique:synthetique@localhost:5432/synthetique',
};
const sub = '0190b000-0000-7000-8000-00000000a0a1' as UUID;
const entra = {
  ENTRA_TENANT_ID: '00000000-0000-4000-8000-0000000000aa',
  OIDC_CLIENT_ID: 'biovigil-synthetique',
  OIDC_REDIRECT_URI: 'https://biovigil.example.test/api/v1/m0/auth/callback',
};

describe('configuration', () => {
  it('refuse le bouchon OIDC en production, sans révéler de valeur', () => {
    try {
      loadApiConfig({ ...base, NODE_ENV: 'production', OIDC_MODE: 'dev-stub' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as Error).message).not.toContain('synthetique');
    }
    expect(() =>
      loadApiConfig({ ...base, ...entra, NODE_ENV: 'production', OIDC_MODE: 'entra-id' }),
    ).not.toThrow();
    expect(() => loadApiConfig({ NODE_ENV: 'test' })).toThrow(ConfigError);
  });

  it('le bouchon refuse lui-même une configuration de production', () => {
    const config = {
      ...loadApiConfig({ ...base, NODE_ENV: 'test' }),
      NODE_ENV: 'production' as const,
    };
    expect(() => new DevOidcStubAuthenticator(config, new ManifestRegistry())).toThrow(ConfigError);
  });

  it('mode entra-id : le bouchon n’authentifie pas ; variables Entra ID exigées', async () => {
    const config = loadApiConfig({ ...base, ...entra, NODE_ENV: 'test', OIDC_MODE: 'entra-id' });
    const auth = createAuthenticator(config, new ManifestRegistry());
    const req = { headers: { authorization: `Bearer ${devStubToken({ sub, roles: ['qa'] })}` } };
    expect(await auth.authenticate(req as never)).toEqual({});
    expect(() => loadApiConfig({ ...base, NODE_ENV: 'test', OIDC_MODE: 'entra-id' })).toThrow(
      /ENTRA_TENANT_ID.*OIDC_CLIENT_ID.*OIDC_REDIRECT_URI/,
    );
  });

  it('empreinte de configuration indépendante des secrets', () => {
    const a = loadApiConfig({ ...base, NODE_ENV: 'test' });
    const b = loadApiConfig({
      ...base,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://autre:x@h:1/d',
    });
    expect(configHash(a)).toBe(configHash(b));
    expect(configHash(a)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('versions des composants', () => {
    expect(packageVersion('@nestjs/core')).toMatch(/^11\./);
    expect(packageVersion('paquet-inexistant-synthetique')).toBe('0.0.0');
  });
});

describe('chargement des manifestes', () => {
  it('plages semver', () => {
    expect(satisfiesRange('0.1.0', '^0.1.0')).toBe(true);
    expect(satisfiesRange('0.1.5', '^0.1.0')).toBe(true);
    expect(satisfiesRange('0.2.0', '^0.1.0')).toBe(false);
    expect(satisfiesRange('1.4.0', '^1.2.0')).toBe(true);
    expect(satisfiesRange('2.0.0', '^1.2.0')).toBe(false);
    expect(satisfiesRange('1.2.9', '~1.2.0')).toBe(true);
    expect(satisfiesRange('1.3.0', '~1.2.0')).toBe(false);
    expect(satisfiesRange('1.2.0', '1.2.0')).toBe(true);
    expect(satisfiesRange('0.1.0-rc.1', '^0.1.0')).toBe(false);
    expect(satisfiesRange('0.0.3', '^0.0.3')).toBe(true);
    expect(satisfiesRange('x', '^0.1.0')).toBe(false);
  });

  it('manifeste conforme', () => {
    expect(validateManifest(syntheticManifest, '0.3.0')).toEqual([]);
  });

  it('refuse un manifeste non conforme (lint des contrats)', () => {
    const bad: BiovigilModuleManifest = {
      module: 'm1',
      contractsVersion: '^9.0.0',
      permissions: [{ code: 'm2.case.read', labelKey: 'x', defaultRoles: [] }],
      entityTypes: [
        {
          module: 'm2',
          type: 'thing',
          labelKey: 'x',
          regulated: true,
          piiPaths: [],
          retentionClass: 'X',
          urlPath: () => '/',
          searchable: false,
        },
      ],
      deadlineRules: [
        {
          code: 'M2_SOMETHING',
          version: 1,
          module: 'm1',
          titleKey: 'x',
          legalBasis: 'x',
          day0DefinitionKey: 'x',
          computation: { kind: 'calendar_days', days: 15 },
          holidayPolicy: 'none',
        } as never,
      ],
      events: [
        defineEvent({
          name: 'core.synthetic.never_registered',
          schemaVersion: 1,
          owner: 'm0',
          payload: z.object({ id: z.string() }).strict(),
        }),
      ],
      subscriptions: [{ consumer: 'm1.sync', event: 'core.config.changed' }],
    };
    const errors = validateManifest(bad, '0.3.0').join('\n');
    for (const code of [
      'MANIFEST_CONTRACTS_VERSION',
      'PERMISSION_PREFIX',
      'ENTITY_MODULE',
      'RULE_PREFIX',
      'MANIFEST_EVENT_OWNER',
      'EVENT_UNREGISTERED',
      'SUBSCRIPTION_UNDECLARED',
    ]) {
      expect(errors).toContain(code);
    }
    expect(() => new ManifestRegistry([bad])).toThrow(ManifestValidationError);
    expect(() => new ManifestRegistry([syntheticManifest, syntheticManifest])).toThrow(
      /MANIFEST_DUPLICATE/,
    );
  });

  it("l'API refuse de démarrer avec un manifeste non conforme", async () => {
    await expect(
      createApiApplication({
        config: loadApiConfig({ ...base, NODE_ENV: 'test' }),
        modules: [{ manifest: { ...syntheticManifest, contractsVersion: '^9.0.0' } }],
      }),
    ).rejects.toThrow(ManifestValidationError);
  });

  it('autorisation provisoire : catalogue, politiques restrictives, refus par défaut', async () => {
    const registry = new ManifestRegistry([
      {
        ...syntheticManifest,
        policies: [
          {
            permission: 'm1.synthetic_case.read',
            evaluate: () => {
              throw new Error('politique en panne');
            },
            descriptionKey: 'x',
          },
        ],
      },
    ]);
    const authz = new RbacAuthzService(registry);
    const ctx = (permissions: string[]) => ({
      actor: { kind: 'user' as const, id: sub, roles: [], permissions: new Set(permissions) },
      locale: 'fr' as const,
      correlationId: 'c',
    });
    expect(await authz.can(ctx(['core.audit.read']), 'core.audit.read')).toBe(true);
    expect(await authz.can(ctx(['m1.synthetic_case.read']), 'm1.synthetic_case.read')).toBe(false);
    expect(await authz.can(ctx(['m1.unknown.read']), 'm1.unknown.read')).toBe(false);
    await expect(authz.assert(ctx([]), 'core.audit.read')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(await authz.listAuthorizedUsers()).toEqual([]);
    expect(registry.modules()).toEqual(['m1']);
    expect(registry.manifest('m1')).toBeDefined();
  });
});

describe('normalisation des erreurs', () => {
  it('statuts du cadriciel', () => {
    expect(codeForStatus(401)).toBe('UNAUTHENTICATED');
    expect(codeForStatus(415)).toBe('VALIDATION');
    expect(codeForStatus(405)).toBe('NOT_FOUND');
    expect(codeForStatus(409)).toBe('CONFLICT');
    expect(codeForStatus(423)).toBe('LOCKED');
    expect(codeForStatus(503)).toBe('INVALID_STATE');
    expect(normalizeError({ statusCode: 413 }, 'c').status).toBe(413);
    expect(normalizeError('chaîne', 'c').status).toBe(500);
    expect(normalizeError({ statusCode: 200 }, 'c').status).toBe(500);
  });
});
