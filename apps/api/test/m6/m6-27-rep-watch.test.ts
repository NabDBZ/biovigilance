// M6-27 — veille des versions REP : base à la première observation, alerte sur un changement,
// aucune ligne si inchangé, version constatée à la main avec raison, tâche de vérification
// manuelle. La version n'est jamais acceptée automatiquement. REQ-M6-015.
import { describe, expect, it } from 'vitest';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

describe('M6-27 — veille des versions REP', () => {
  it('@REQ-M6-015 changement simulé : observation `changed` et tâche de revue', async () => {
    const t = createM6TestBed('2026-12-07T15:00:00Z');
    const sys = t.system();
    expect(await t.repWatch.observe(sys, { template: 'rt', version: '2.1' })).toMatchObject({
      recorded: true,
      changed: false,
    });
    expect(await t.repWatch.observe(sys, { template: 'rt', version: '2.1' })).toMatchObject({
      recorded: false,
      changed: false,
    });
    const alert = await t.repWatch.observe(sys, {
      template: 'rt',
      version: '2.2',
      sourceSha256: 'a'.repeat(64),
    });
    expect(alert).toMatchObject({ recorded: true, changed: true, version: '2.2' });
    const list = await t.repWatch.list(t.as('regulatory_affairs'));
    expect(list.map((r) => [r.template, r.version, r.source, r.changed])).toEqual([
      ['rt', '2.1', 'watch', false],
      ['rt', '2.2', 'watch', true],
    ]);
    expect(list[1]?.taskId).toBeDefined();
    // Chaque modèle a sa propre base : un premier CO n'est pas un changement.
    expect(await t.repWatch.observe(sys, { template: 'co', version: '2.0' })).toMatchObject({
      changed: false,
    });
  });

  it('@REQ-M6-015 version constatée à la main : raison obligatoire, droit de gestion du profil', async () => {
    const t = createM6TestBed('2026-12-07T15:00:00Z');
    await expect(
      t.repWatch.recordManual(t.as('regulatory_affairs'), { template: 'pi', version: '1.4' }),
    ).rejects.toBeDefined();
    const v = await t.repWatch.recordManual(t.as('regulatory_affairs'), {
      template: 'pi',
      version: '1.4',
      reason: 'Lue sur la page publique',
    });
    expect(v).toMatchObject({ template: 'pi', version: '1.4', source: 'manual', changed: false });
    await expect(
      t.repWatch.recordManual(t.as('read_only_auditor'), {
        template: 'pi',
        version: '1.5',
        reason: 'x',
      }),
    ).rejects.toBeDefined();
  });

  it('tâche de vérification manuelle (lecture désactivée)', async () => {
    const t = createM6TestBed('2026-12-07T15:00:00Z');
    const id = await t.repWatch.manualCheckTask(t.system(), 'fetch_disabled');
    expect(id).toBeDefined();
  });
});
