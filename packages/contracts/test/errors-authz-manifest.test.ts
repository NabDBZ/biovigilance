import { describe, expect, it } from 'vitest';
import {
  BIOVIGIL_ERROR_CODES,
  BiovigilError,
  CORE_PERMISSION_CODES,
  CORE_PERMISSIONS,
  ERROR_HTTP_STATUS,
  ROLE_CODES,
  ROLE_DEFINITIONS,
  defineManifest,
  errorResponseSchema,
  isBiovigilError,
  permissionCodeSchema,
  permissionDefSchema,
  permissionPrefixFor,
  retentionClassDefSchema,
} from '../src/index.js';

describe('errors', () => {
  it('le message vaut le code (aucune PII) et la réponse est normalisée', () => {
    const err = new BiovigilError('REASON_REQUIRED', 'errors.reason_required', { path: 'reason' });
    expect(err.message).toBe('REASON_REQUIRED');
    expect(err.httpStatus).toBe(400);
    const body = err.toResponse('corr-1');
    expect(errorResponseSchema.parse(body)).toEqual(body);
    expect(isBiovigilError(err)).toBe(true);
    expect(isBiovigilError(new Error('x'))).toBe(false);
  });

  it('chaque code a un statut HTTP', () => {
    for (const code of BIOVIGIL_ERROR_CODES) expect(ERROR_HTTP_STATUS[code]).toBeGreaterThan(399);
  });

  it('refuse un corps d’erreur avec un champ inconnu', () => {
    expect(
      errorResponseSchema.safeParse({
        error: { code: 'FORBIDDEN', i18nKey: 'k', correlationId: 'c', message: 'Jean' },
      }).success,
    ).toBe(false);
  });
});

describe('authz', () => {
  it('préfixe de permission par module', () => {
    expect(permissionPrefixFor('m0')).toBe('core');
    expect(permissionPrefixFor('m4')).toBe('m4');
  });

  it('valide le format des permissions', () => {
    expect(permissionCodeSchema.safeParse('m6.submission.mark_sent').success).toBe(true);
    expect(permissionCodeSchema.safeParse('core.user').success).toBe(false);
    expect(permissionCodeSchema.safeParse('m9.case.read').success).toBe(false);
    expect(permissionCodeSchema.safeParse('m8.dashboard.read').success).toBe(true);
  });

  it('le catalogue M0 est complet, unique, valide et ne cite que des rôles connus', () => {
    const codes = CORE_PERMISSIONS.map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect([...codes].sort()).toEqual([...CORE_PERMISSION_CODES].sort());
    for (const p of CORE_PERMISSIONS) {
      const { conditionalRoles: _c, ...def } = p;
      expect(permissionDefSchema.safeParse(def).success).toBe(true);
      for (const r of p.defaultRoles) expect(ROLE_CODES).toContain(r);
      for (const r of p.conditionalRoles ?? []) expect(p.defaultRoles).toContain(r);
    }
  });

  it('séparation des tâches : l’admin système ne signe ni ne démasque', () => {
    const forAdmin = CORE_PERMISSIONS.filter((p) => p.defaultRoles.includes('admin_system')).map(
      (p) => p.code,
    );
    expect(forAdmin).not.toContain('core.document.review');
    expect(forAdmin).not.toContain('core.document.approve');
    expect(forAdmin).not.toContain('core.pii.unmask');
  });

  it('chaque rôle a une définition', () => {
    expect(ROLE_DEFINITIONS.map((r) => r.code)).toEqual([...ROLE_CODES]);
  });
});

describe('manifest', () => {
  it('defineManifest accepte un manifeste valide et refuse un module inconnu', () => {
    const m = defineManifest({
      module: 'm1',
      contractsVersion: '^0.1.0',
      permissions: [],
      entityTypes: [],
    } as never);
    expect(m).toBeDefined();
    expect(() => defineManifest({ module: 'm9', contractsVersion: '^0.1.0' } as never)).toThrow();
    expect(() => defineManifest({ module: 'm1', contractsVersion: 'latest' } as never)).toThrow();
  });

  it('valide une classe de conservation', () => {
    expect(
      retentionClassDefSchema.safeParse({
        code: 'PV_RECORDS_25Y',
        version: 1,
        titleKey: 'retention.pv_records',
        legalBasis: 'RAD C.01.020',
        trigger: 'created',
        durationYears: 25,
        endAction: 'review',
      }).success,
    ).toBe(true);
    expect(
      retentionClassDefSchema.safeParse({
        code: 'pv',
        version: 1,
        titleKey: 'k',
        legalBasis: 'x',
        trigger: 'created',
        durationYears: 0,
        endAction: 'review',
      }).success,
    ).toBe(false);
  });
});
