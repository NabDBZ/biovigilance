// REQ-M8-012 : projection PostgreSQL idempotente et reconstructible (base jetable).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createM8ScratchDb, hasDatabase, type M8ScratchDb } from '../test-support/scratch-db.js';
import { PrismaProjectionStore } from './prisma-store.js';
import { ProjectionService, type ProjectedEvent } from './projector.js';

const id = (n: number) => `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const SIG = id(900);
const events: ProjectedEvent[] = [
  {
    id: id(1),
    name: 'safety.signal.detected',
    occurredAt: '2027-01-05T15:00:00Z',
    payload: { signalId: SIG, substanceId: id(11), sourceType: 'literature', sourceRefs: [] },
  },
  {
    id: id(2),
    name: 'safety.signal.validated',
    occurredAt: '2027-01-06T15:00:00Z',
    payload: { signalId: SIG, priority: 'high', rationale: 'x' },
  },
  {
    id: id(3),
    name: 'safety.signal.closed',
    occurredAt: '2027-02-10T15:00:00Z',
    payload: { signalId: SIG, conclusion: 'refuted', reason: 'x' },
  },
  {
    id: id(4),
    name: 'safety.risk_communication.disseminated',
    occurredAt: '2027-02-20T15:00:00Z',
    payload: {
      riskCommId: id(5),
      disseminatedAt: '2027-02-20T15:00:00Z',
      distributionDueAt: '2027-02-27T15:00:00Z',
    },
  },
];

describe.skipIf(!hasDatabase)('M8-04 projection PostgreSQL', () => {
  let db: M8ScratchDb;
  beforeAll(async () => {
    db = await createM8ScratchDb('proj');
  }, 180_000);
  afterAll(async () => {
    await db?.close();
  });

  it('applique, rejoue et reconstruit sans changer l’état', async () => {
    const store = new PrismaProjectionStore(db.prisma);
    const svc = new ProjectionService(store);
    for (const e of [...events].reverse()) await svc.apply(e);
    const ref = { facts: await store.listFacts(), states: await store.listStates() };
    expect(ref.facts).toHaveLength(4);
    expect(ref.states).toHaveLength(1);
    expect(ref.states[0]).toMatchObject({ state: 'closed', attributes: { validated: true } });
    // Doublons : aucun effet (unicité type de fait + événement).
    for (const e of events) await svc.apply(e);
    expect({ facts: await store.listFacts(), states: await store.listStates() }).toEqual(ref);
    // Reconstruction complète.
    await svc.rebuild(events);
    expect({ facts: await store.listFacts(), states: await store.listStates() }).toEqual(ref);
    const { rows } = await db.client.query(`SELECT count(*)::int AS n FROM m8_fact_daily`);
    expect(rows[0].n).toBe(4);
  });
});
