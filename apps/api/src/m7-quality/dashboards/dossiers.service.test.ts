import { describe, expect, it } from 'vitest';
import { createM7TestBed } from '../test-support/setup.js';

describe('REQ-M7-027 REQ-M7-037 dossiers de suivi (écrans M7-27 à M7-29)', () => {
  it('état, échéance du moteur, responsable et prochaine action ; incidents réservés au registre', async () => {
    const t = createM7TestBed();
    const owner = '01900000-0000-7000-8000-0000000000d1';
    const d = await t.svc.deviations.create(t.as(['pv_specialist']), {
      planned: false,
      source: 'process',
      description: 'Écart synthétique de procédure',
      detectedAt: t.clock.now().toISOString(),
      ownerId: owner,
    });
    await t.svc.incidents.report(t.as(['employee']), {
      infoDescription: 'Texte synthétique',
      circumstances: 'Texte synthétique',
      awareAt: t.clock.now().toISOString(),
    });
    const qa = await t.svc.dossiers.list(t.as(['qa']), {});
    const dev = qa.items.find((x) => x.id === d.id)!;
    expect(dev).toMatchObject({
      kind: 'deviation',
      status: 'opened',
      nextAction: 'investigate',
      owner: { userId: owner },
    });
    expect(dev.dueAt).not.toBeNull();
    const inc = qa.items.find((x) => x.kind === 'privacy_incident')!;
    expect(inc).toMatchObject({ status: 'reported', nextAction: 'contain', title: inc.number });
    expect(qa.items[0]?.kind).toBe('privacy_incident');
    const spec = await t.svc.dossiers.list(t.as(['pv_specialist']), {});
    expect(spec.items.some((x) => x.kind === 'privacy_incident')).toBe(false);
    expect((await t.svc.dossiers.list(t.as(['qa']), { kind: 'deviation' })).items).toHaveLength(1);
  });
});
