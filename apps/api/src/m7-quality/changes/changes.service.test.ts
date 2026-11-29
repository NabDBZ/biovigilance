import { describe, expect, it } from 'vitest';
import { createM7TestBed } from '../test-support/setup.js';
import { CHANGE_MACHINE, modulesOfPath } from './changes.service.js';

const reason = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { details?: { reason?: string } }) => e.details?.reason ?? String(e),
  );

describe('REQ-M7-015 changements : modules touchés et machine à états', () => {
  it('déduit les modules des chemins modifiés', () => {
    expect(modulesOfPath('packages/deadlines/rules/m1')).toEqual(['m1']);
    expect(modulesOfPath('apps/api/src/m6-submissions/x.ts')).toEqual(['m6']);
    expect(modulesOfPath('docs/specs/modules/M4_approvisionnement.md')).toEqual(['m4']);
    expect(modulesOfPath('packages/audit/src/chain.ts')).toEqual(['m0']);
    expect(modulesOfPath('README.md')).toEqual([]);
  });

  it('états terminaux sans sortie', () => {
    expect(CHANGE_MACHINE.closed).toEqual([]);
    expect(CHANGE_MACHINE.rejected).toEqual([]);
  });

  it('refuse les transitions hors flux, la PII en texte libre et une urgence non catégorisée', async () => {
    const t = createM7TestBed();
    const author = t.as(['pv_specialist']);
    await expect(
      reason(
        t.svc.changes.create(author, {
          title: 'x',
          description: 'Patient joignable à patient@exemple.test',
          reason: 'x',
          category: 'minor',
        }),
      ),
    ).resolves.toBe('pii_in_free_text');
    const c = await t.svc.changes.create(author, {
      title: 'x',
      description: 'Changement de configuration synthétique',
      reason: 'x',
      category: 'minor',
    });
    expect(c.number).toMatch(/^BIO-CR-2026-001$/);
    const qa = t.as(['qa']);
    await expect(reason(t.svc.changes.act(qa, c.id, 'close', {}))).resolves.toBe(
      'invalid_transition',
    );
    await expect(
      reason(t.svc.changes.act(t.as(['admin_system']), c.id, 'implement', { reason: 'x' })),
    ).resolves.toBe('invalid_transition');
    await expect(reason(t.svc.changes.act(qa, c.id, 'reject', { reason: 'x' }))).resolves.toBe(
      'invalid_transition',
    );
    await t.svc.changes.act(author, c.id, 'submit', {});
    await t.svc.changes.act(qa, c.id, 'submit', {});
    await expect(reason(t.svc.changes.act(qa, c.id, 'reject', {}))).resolves.toBe(
      'reason_required',
    );
    const r = await t.svc.changes.act(qa, c.id, 'reject', { reason: 'Hors périmètre' });
    expect(r.status).toBe('rejected');
    expect((await t.svc.changes.list(qa, { status: 'rejected' })).items).toHaveLength(1);
  });
});
