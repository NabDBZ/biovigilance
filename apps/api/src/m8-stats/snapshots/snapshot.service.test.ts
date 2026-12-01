// REQ-M8-005 REQ-M8-003 REQ-M8-002 REQ-M8-010 : instantanés figés, signés (esign), immuables.
import { m8SnapshotViewSchema } from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256Hex } from '../common/platform.js';
import {
  approveCatalogue,
  createM8TestBed,
  proofFor,
  type M8TestBed,
} from '../test-support/setup.js';

const F = {
  from: '2027-01-01',
  to: '2027-02-28',
  asOf: '2027-03-01T05:00:00.000Z',
  granularity: 'month',
};
const body = (over: Record<string, unknown> = {}) => ({
  title: 'Comité de PV — février',
  kind: 'committee',
  metrics: ['KPI-M8-001', 'KPI-M8-002', 'KPI-M8-050'],
  filters: F,
  audience: 'internal',
  ...over,
});

async function frozen(t: M8TestBed, over: Record<string, unknown> = {}) {
  await approveCatalogue(t);
  const ra = t.as('regulatory_affairs');
  const s = await t.snapshots.create(ra, body(over));
  return { ra, s, f: await t.snapshots.freeze(ra, { id: s.id }) };
}

async function signed(t: M8TestBed) {
  const { ra, s } = await frozen(t);
  await t.snapshots.submit(ra, { id: s.id });
  const qa = t.as('qa');
  const ch = await t.snapshots.signChallenge(qa, { id: s.id });
  const out = await t.snapshots.sign(qa, { id: s.id }, { esign: proofFor(t, qa, ch.challengeId) });
  return { ra, qa, s, out };
}

describe('REQ-M8-005 instantané : gel, hachage, signature', () => {
  it('brouillon, gel côté serveur (valeurs, définitions, empreinte), numéro BIO-STAT-AAAA-NNNNNN', async () => {
    const t = createM8TestBed();
    await approveCatalogue(t);
    const ra = t.as('regulatory_affairs');
    const draft = await t.snapshots.create(ra, body({ kind: 'adhoc' }));
    expect(draft).toMatchObject({
      status: 'draft',
      number: 'BIO-STAT-2027-000001',
      smallCellThreshold: 5,
    });
    expect(draft.payload).toBeUndefined();
    const f = await t.snapshots.freeze(ra, { id: draft.id });
    expect(m8SnapshotViewSchema.safeParse(f).success).toBe(true);
    expect(f.status).toBe('frozen');
    expect(f.payload).toHaveLength(3);
    expect(f.payload![0]!.series[0]!.points.map((p) => p.value)).toEqual([4, 2]);
    expect(f.definitionsManifest!.map((m) => m.code)).toEqual([
      'KPI-M8-001',
      'KPI-M8-002',
      'KPI-M8-050',
    ]);
    expect(f.hashSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(t.core.events.published('stats.snapshot.frozen')).toHaveLength(1);
    // Le hachage est recalculable à partir du contenu figé.
    const again = sha256Hex(
      canonicalJson({
        number: f.number,
        kind: f.kind,
        filters: F,
        period: [f.periodFrom, f.periodTo, undefined, undefined],
        asOf: f.asOf,
        audience: f.audience,
        threshold: f.smallCellThreshold,
        manifest: f.definitionsManifest,
        payload: f.payload,
      }),
    );
    expect(again).toBe(f.hashSha256);
  });

  it('REQ-M8-003 : refuse de figer une définition non approuvée', async () => {
    const t = createM8TestBed();
    const ra = t.as('regulatory_affairs');
    const s = await t.snapshots.create(ra, body());
    await expect(t.snapshots.freeze(ra, { id: s.id })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('REQ-M8-002 : un instantané de comité masque les petits nombres et fige le seuil', async () => {
    const t = createM8TestBed();
    const { f } = await frozen(t, { metrics: ['KPI-M8-002'] });
    expect(f.smallCellThreshold).toBe(5);
    for (const s of f.payload![0]!.series)
      for (const p of s.points) expect(p).toMatchObject({ suppressed: true, display: '< 5' });
  });

  it('seul le créateur fige ; seuls les rôles autorisés créent', async () => {
    const t = createM8TestBed();
    await approveCatalogue(t);
    const s = await t.snapshots.create(t.as('regulatory_affairs'), body());
    await expect(
      t.snapshots.freeze(t.other('regulatory_affairs'), { id: s.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(t.snapshots.create(t.as('pv_specialist'), body())).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('soumission, signature (esign) par la QA : instantané signé, document signé, événement', async () => {
    const t = createM8TestBed();
    const { qa, s, out } = await signed(t);
    expect(out.status).toBe('signed');
    expect(out.signatureId).toBeDefined();
    expect(t.core.events.published('stats.snapshot.signed')).toHaveLength(1);
    // Défi refusé à un rôle sans permission de signature.
    await expect(
      t.snapshots.signChallenge(t.as('regulatory_affairs'), { id: s.id }),
    ).rejects.toBeDefined();
    const list = await t.snapshots.list(qa);
    expect(list.items[0]).toMatchObject({ id: s.id, status: 'signed' });
  });

  it('un instantané signé est immuable ; la tentative est refusée et auditée', async () => {
    const t = createM8TestBed();
    const { qa, s } = await signed(t);
    await expect(t.snapshots.modify(qa, { id: s.id }, { frozenPayload: [] })).rejects.toMatchObject(
      { code: 'LOCKED' },
    );
    const hist = await t.core.audit.history(qa, {
      module: 'm8',
      type: 'snapshot',
      id: s.id as never,
    });
    const denied = hist.find((h) => (h.metadata as { denied?: boolean } | undefined)?.denied);
    expect(denied).toMatchObject({
      action: 'update',
      metadata: { denied: true, status: 'signed', fields: ['frozenPayload'] },
    });
    // Refiger un instantané déjà figé est aussi refusé.
    await expect(
      t.snapshots.freeze(t.as('regulatory_affairs'), { id: s.id }),
    ).rejects.toMatchObject({ code: 'LOCKED' });
    // Le dépôt (comme le déclencheur SQL) refuse l'écriture du contenu figé.
    const row = (await t.store.snapshots.get(s.id))!;
    await expect(
      t.store.snapshots.save({} as never, { ...row, frozenPayload: [] }),
    ).rejects.toThrow('BIOVIGIL_M8_IMMUTABLE');
  });

  it('renvoi motivé par la QA : l’instantané reste figé et peut être soumis de nouveau', async () => {
    const t = createM8TestBed();
    const { ra, s } = await frozen(t);
    await t.snapshots.submit(ra, { id: s.id });
    const qa = t.as('qa');
    const back = await t.snapshots.returnToAuthor(
      qa,
      { id: s.id },
      { reason: 'Périmètre à confirmer' },
    );
    expect(back.status).toBe('frozen');
    expect(back.hashSha256).toBeDefined();
    await expect(
      t.snapshots.returnToAuthor(qa, { id: s.id }, { reason: 'x' }),
    ).rejects.toBeDefined();
    expect((await t.snapshots.submit(ra, { id: s.id })).status).toBe('in_review');
  });

  it('remplacement par la QA : nouvel instantané lié, ancien « superseded », événement', async () => {
    const t = createM8TestBed();
    const { qa, s } = await signed(t);
    await expect(
      t.snapshots.supersede(t.as('regulatory_affairs'), { id: s.id }, { reason: 'Correction' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const fresh = await t.snapshots.supersede(qa, { id: s.id }, { reason: 'Données corrigées' });
    expect(fresh).toMatchObject({ status: 'draft', number: 'BIO-STAT-2027-000002' });
    const old = await t.snapshots.get(qa, { id: s.id });
    expect(old).toMatchObject({ status: 'superseded', supersededById: fresh.id });
    expect(old.hashSha256).toBeDefined();
    expect(t.core.events.published('stats.snapshot.superseded')).toHaveLength(1);
  });

  it('executive_reader ne voit que les instantanés signés', async () => {
    const t = createM8TestBed();
    const { ra, s } = await frozen(t);
    const exec = t.as('executive_reader');
    expect((await t.snapshots.list(exec)).items).toEqual([]);
    await expect(t.snapshots.get(exec, { id: s.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await t.snapshots.submit(ra, { id: s.id });
    const qa = t.as('qa');
    const ch = await t.snapshots.signChallenge(qa, { id: s.id });
    await t.snapshots.sign(qa, { id: s.id }, { esign: proofFor(t, qa, ch.challengeId) });
    expect((await t.snapshots.list(exec)).items).toHaveLength(1);
  });
});
