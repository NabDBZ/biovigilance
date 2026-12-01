/**
 * Ajouts de `@biovigil/contracts` 0.2.0 (lot M0-59b) : métadonnée PII du socle, flags de
 * manifeste, formes d'échéance (`anchor.atLocalTime`, `notAfter`, rappels `afterDay0`), statut
 * « action » et événements retirés du registre.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  FEATURE_FLAG_KEY_PATTERN,
  PII_MARKER,
  PII_OPENAPI_EXTENSION,
  RETIRED_EVENTS,
  RULE_CODE_REGISTRY,
  collectPiiPaths,
  deadlineComputationSchema,
  deadlineReminderDefSchema,
  defineManifest,
  featureFlagIssues,
  findRegisteredEvent,
  findRetiredEvent,
  isPiiDescription,
  isPiiSchema,
  m1,
  maskedValueSchema,
  pii,
  scheduleInputSchema,
  type ApiRouteDef,
  type FeatureFlagDef,
} from '../src/index.js';
import { generateOpenApiDocument, markPiiSchemas } from '../src/openapi.js';

describe('métadonnée PII du socle', () => {
  it('pii() marque la description ; isPiiSchema traverse les enveloppes', () => {
    const name = pii(z.string(), 'nom du déclarant');
    expect(name.description).toBe(`${PII_MARKER} nom du déclarant`);
    expect(isPiiSchema(name.optional().nullable())).toBe(true);
    expect(isPiiSchema(pii(z.string()).default('x'))).toBe(true);
    expect(isPiiSchema(pii(z.string()).transform((v) => v.trim()))).toBe(true);
    expect(isPiiSchema(z.string().describe('autre'))).toBe(false);
    expect(isPiiDescription(undefined)).toBe(false);
  });

  it('collectPiiPaths : objets, tableaux, unions, enregistrements, lecture seule', () => {
    const schema = z.object({
      id: z.string(),
      reporter: z.object({ name: pii(z.string()) }).optional(),
      list: z.array(z.object({ email: pii(z.string()) })),
      either: z.union([z.object({ a: pii(z.string()) }), z.object({ b: z.number() })]),
      map: z.record(z.string(), pii(z.string())),
      frozen: z.object({ dob: pii(z.string()) }).readonly(),
    });
    expect(collectPiiPaths(schema)).toEqual([
      '$.reporter.name',
      '$.list[].email',
      '$.either.a',
      '$.map{}',
      '$.frozen.dob',
    ]);
    expect(maskedValueSchema.parse({ masked: true, kind: 'name' })).toEqual({
      masked: true,
      kind: 'name',
    });
  });

  it('M1 réexporte la métadonnée du socle (mêmes fonctions)', () => {
    expect(m1.pii).toBe(pii);
    expect(m1.collectPiiPaths).toBe(collectPiiPaths);
    expect(m1.maskedValueSchema).toBe(maskedValueSchema);
  });

  it('OpenAPI : extension x-biovigil-pii sur les schémas marqués', () => {
    const route: ApiRouteDef = {
      module: 'm1',
      method: 'post',
      path: '/api/v1/m1/things',
      operationId: 'createPiiThing',
      summary: 'Créer',
      access: 'm1.intake.submit',
      request: { body: z.object({ name: pii(z.string(), 'nom'), count: z.number() }).strict() },
      responses: [{ status: 201, description: 'Créée' }],
    };
    const doc = generateOpenApiDocument([route], { title: 't', version: '0.2.0' });
    const body = JSON.stringify(doc.paths['/api/v1/m1/things']);
    expect(body).toContain(`"${PII_OPENAPI_EXTENSION}":true`);
    expect(body.match(/x-biovigil-pii/g)).toHaveLength(1);
    // Graphe avec cycle : pas de boucle infinie.
    const cyclic: Record<string, unknown> = { description: '[PII] x' };
    cyclic.self = cyclic;
    expect(markPiiSchemas(cyclic)[PII_OPENAPI_EXTENSION]).toBe(true);
  });
});

describe('flags de manifeste (INT-15)', () => {
  const flag: FeatureFlagDef = {
    key: 'm4.recall.auto_close',
    prudentDefault: false,
    descriptionKey: 'm4.flags.recall_auto_close',
    approverRole: 'qa',
    openQuestion: 'QO-86',
  };
  const base = {
    module: 'm4' as const,
    contractsVersion: '^0.2.0',
    permissions: [],
    entityTypes: [],
    deadlineRules: [],
    events: [],
  };

  it('accepte un flag valide ; clé `<module>.<flag>`', () => {
    expect(featureFlagIssues('m4', [flag])).toEqual([]);
    expect(defineManifest({ ...base, featureFlags: [flag] }).featureFlags).toHaveLength(1);
    expect(FEATURE_FLAG_KEY_PATTERN.test('m1.hc_cv_format')).toBe(true);
    expect(FEATURE_FLAG_KEY_PATTERN.test('hc_cv_format')).toBe(false);
  });

  it('refuse une clé d’un autre module, un doublon, une valeur prudente absente ou une QO mal formée', () => {
    const issues = featureFlagIssues('m4', [
      { ...flag, key: 'm1.x' },
      flag,
      flag,
      { ...flag, key: 'm4.y', prudentDefault: undefined as unknown as boolean },
      { ...flag, key: 'm4.z', openQuestion: 'question 86' },
    ]).join('\n');
    expect(issues).toContain('m1.x : la clé doit commencer par « m4. »');
    expect(issues).toContain('m4.recall.auto_close : flag en double');
    expect(issues).toContain('m4.y : champs invalides (prudentDefault)');
    expect(issues).toContain('m4.z : champs invalides (openQuestion)');
    expect(() => defineManifest({ ...base, featureFlags: [{ ...flag, key: 'm1.x' }] })).toThrow(
      /manifeste m4/,
    );
  });

  it('M1 déclare ses 13 indicateurs au manifeste, valeurs prudentes et approbation pv_head', () => {
    expect(m1.M1_MANIFEST.featureFlags).toHaveLength(15);
    expect(m1.M1_MANIFEST.contractsVersion).toBe('^0.3.0');
    expect(featureFlagIssues('m1', m1.M1_MANIFEST.featureFlags)).toEqual([]);
    for (const f of m1.M1_MANIFEST.featureFlags ?? []) expect(f.approverRole).toBe('pv_head');
    const format = m1.M1_FEATURE_FLAGS.find((f) => f.specName === 'HC_CV_FORMAT');
    expect(format).toMatchObject({
      key: 'm1.hc_cv_format',
      prudentDefault: 'R2',
      openQuestion: 'Q-01',
    });
  });
});

describe('formes d’échéance 0.2.0', () => {
  it('anchor.atLocalTime : HH:MM sur 24 h', () => {
    const ok = { kind: 'anchor', anchor: 'day_of_next_month', day: 1, atLocalTime: '08:00' };
    expect(deadlineComputationSchema.parse(ok)).toEqual(ok);
    for (const atLocalTime of ['8:00', '24:00', '23:60', '']) {
      expect(deadlineComputationSchema.safeParse({ ...ok, atLocalTime }).success).toBe(false);
    }
  });

  it('rappel afterDay0 strictement positif', () => {
    const to = [{ owner: true as const }];
    expect(deadlineReminderDefSchema.safeParse({ afterDay0: 'P5D', to }).success).toBe(true);
    expect(deadlineReminderDefSchema.safeParse({ afterDay0: 'PT4H', to }).success).toBe(true);
    expect(deadlineReminderDefSchema.safeParse({ afterDay0: 'P0D', to }).success).toBe(false);
    expect(deadlineReminderDefSchema.safeParse({ afterDay0: 'P-5D', to }).success).toBe(false);
  });

  it('ScheduleInput.notAfter : instant UTC facultatif', () => {
    const input = {
      rule: 'M1_HC_ACK_REJECT_RESUBMIT_1BD',
      entity: { module: 'm1', type: 'icsr_e2b_ack', id: '01890a5d-ac96-774b-bcce-b302099a8057' },
      day0: '2027-03-10',
    };
    expect(scheduleInputSchema.safeParse(input).success).toBe(true);
    expect(
      scheduleInputSchema.safeParse({ ...input, notAfter: '2027-03-11T17:00:00Z' }).success,
    ).toBe(true);
    expect(scheduleInputSchema.safeParse({ ...input, notAfter: 'demain' }).success).toBe(false);
  });
});

describe('registre 04 corrigé (M0-59b)', () => {
  const rule = (code: string) => RULE_CODE_REGISTRY.find((r) => r.code === code);

  it('formes corrigées et statut « action »', () => {
    expect(rule('M6_DOSSIER_ID_WINDOW')?.shape).toBe('offset_before');
    expect(rule('M6_CERT_EXPIRY')?.shape).toBe('offset_before');
    expect(rule('M1_PARTNER_RECONCILIATION')?.shape).toBe('months');
    expect(rule('M1_HC_DOWNGRADE_STOP')).toMatchObject({ status: 'action', shape: null });
  });

  it('icsr.config.flag_changed est retiré (INT-15)', () => {
    expect(findRegisteredEvent('icsr.config.flag_changed')).toBeUndefined();
    expect(findRetiredEvent('icsr.config.flag_changed')).toMatchObject({ emitter: 'm1' });
    expect(RETIRED_EVENTS).toHaveLength(1);
  });
});
