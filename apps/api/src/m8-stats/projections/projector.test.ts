// REQ-M8-012 REQ-M8-001 : projections par événements, idempotentes, reconstructibles.
import { FORBIDDEN_EVENT_PAYLOAD_FIELDS } from '@biovigil/contracts';
import { M8_CONSUMED_EVENTS, m8ConsumerName, M8_SUBSCRIPTIONS } from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { M8_EVENT_MAPPINGS, M8_UNMAPPED_EVENTS } from './mappings.js';
import {
  eventFacts,
  InMemoryProjectionStore,
  ProjectionService,
  stateFacts,
  type ProjectedEvent,
} from './projector.js';
import { registerM8Projections } from './subscriptions.js';
import { compute } from '../metrics/compute.js';
import { M8_METRIC_CATALOGUE } from '@biovigil/contracts/m8';

const id = (n: number) => `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
let seq = 0;
const ev = (
  name: string,
  occurredAt: string,
  payload: Record<string, unknown>,
): ProjectedEvent => ({
  id: id(++seq),
  name,
  occurredAt,
  payload,
});

const SIG = id(900);
const flow: ProjectedEvent[] = [
  ev('safety.signal.detected', '2027-01-05T15:00:00Z', {
    signalId: SIG,
    substanceId: id(1),
    sourceType: 'literature',
    sourceRefs: [],
  }),
  ev('safety.signal.validated', '2027-01-06T15:00:00Z', {
    signalId: SIG,
    priority: 'high',
    rationale: 'x',
  }),
  ev('safety.signal.closed', '2027-02-10T15:00:00Z', {
    signalId: SIG,
    conclusion: 'refuted',
    reason: 'x',
  }),
  ev('safety.signal.reopened', '2027-02-12T15:00:00Z', {
    signalId: SIG,
    conclusion: 'refuted',
    reason: 'y',
  }),
  ev('supply.recall.decided', '2027-01-20T15:00:00Z', {
    recallId: id(901),
    number: 'R-1',
    recallClass: 'II',
    decisionAt: '2027-01-20T15:00:00Z',
    lotIds: [],
    productPresentationIds: [id(2)],
    causesShortage: false,
  }),
  ev('core.deadline.scheduled', '2027-01-10T15:00:00Z', {
    deadlineId: id(902),
    rule: 'M1_X',
    entity: { type: 'icsr_case', id: id(3) },
    dueAt: '2027-01-20T15:00:00Z',
  }),
  ev('core.deadline.met', '2027-01-18T15:00:00Z', {
    deadlineId: id(902),
    rule: 'M1_X',
    entity: { type: 'icsr_case', id: id(3) },
    dueAt: '2027-01-20T15:00:00Z',
    metAt: '2027-01-18T15:00:00Z',
    lateByMinutes: 0,
  }),
  ev('safety.risk_communication.disseminated', '2027-02-20T15:00:00Z', {
    riskCommId: id(903),
    disseminatedAt: '2027-02-20T15:00:00Z',
    distributionDueAt: '2027-02-27T15:00:00Z',
  }),
  ev('training.assignment.created', '2027-01-03T15:00:00Z', { userId: id(4), sopVersionId: id(5) }),
];

const run = async (events: ProjectedEvent[]) => {
  const store = new InMemoryProjectionStore();
  const svc = new ProjectionService(store);
  for (const e of events) await svc.apply(e);
  return store.snapshot();
};

describe('REQ-M8-012 rejeu complet = même état', () => {
  it('quel que soit l’ordre de livraison et avec des doublons', async () => {
    const ref = await run(flow);
    expect(await run([...flow].reverse())).toEqual(ref);
    expect(await run([...flow, ...flow])).toEqual(ref);
    const shuffled = [
      flow[4]!,
      flow[1]!,
      flow[8]!,
      flow[3]!,
      flow[0]!,
      flow[6]!,
      flow[2]!,
      flow[7]!,
      flow[5]!,
    ];
    expect(await run(shuffled)).toEqual(ref);
  });

  it('rebuild vide la projection puis rejoue le même flux', async () => {
    const store = new InMemoryProjectionStore();
    const svc = new ProjectionService(store);
    for (const e of flow) await svc.apply(e);
    const ref = store.snapshot();
    await store.putState({ ...store.states.values().next().value!, state: 'corrompu' });
    await svc.rebuild(flow);
    expect(store.snapshot()).toEqual(ref);
  });

  it('un événement déjà appliqué ne duplique pas le fait', async () => {
    const store = new InMemoryProjectionStore();
    const svc = new ProjectionService(store);
    await svc.apply(flow[7]!);
    await svc.apply(flow[7]!);
    expect(store.facts.size).toBe(1);
  });
});

describe('états courants', () => {
  it('signal : ouvert, validé, fermé puis rouvert', async () => {
    const snap = await run(flow.slice(0, 4));
    const s = snap.states.find((x) => x.entityId === SIG)!;
    expect(s.state).toBe('reopened');
    expect(s.closedAt).toBeNull();
    expect(s.attributes['validated']).toBe(true);
    const closed = (await run(flow.slice(0, 3))).states.find((x) => x.entityId === SIG)!;
    expect(closed.closedAt).toBe('2027-02-10T15:00:00.000Z');
    expect(closed.openedAt).toBe('2027-01-05T15:00:00.000Z');
  });

  it('alimente le moteur : signaux ouverts à la fin de janvier', async () => {
    const snap = await run(flow.slice(0, 3));
    const def = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-010')!;
    const res = compute({
      expr: def.expr,
      facts: [...stateFacts(snap.states), ...eventFacts(snap.facts)],
      from: '2027-01-01',
      to: '2027-02-28',
      asOf: '2027-03-01T05:00:00Z',
    });
    const get = (k: string) => res.series.find((s) => s.key === k)!.cells.map((c) => c.value);
    expect(get('open_validated')).toEqual([1, 0]);
    expect(get('closed')).toEqual([0, 1]);
  });
});

describe('REQ-M8-001 aucune PII dans la projection', () => {
  it('chaque événement consommé a une correspondance', () => {
    expect(M8_UNMAPPED_EVENTS).toEqual([]);
    expect(Object.keys(M8_EVENT_MAPPINGS).sort()).toEqual([...M8_CONSUMED_EVENTS].sort());
  });

  it('une charge utile avec identité ne laisse aucune trace', async () => {
    const snap = await run([
      ev('training.assignment.created', '2027-01-03T15:00:00Z', {
        userId: id(4),
        sopVersionId: id(5),
      }),
      ev('core.signature.applied', '2027-01-03T15:00:00Z', {
        signatureId: id(6),
        target: {},
        meaning: 'approved',
        signerUserId: id(7),
        signedAt: '2027-01-03T15:00:00Z',
        signedHash: 'h',
      }),
    ]);
    const text = JSON.stringify(snap);
    for (const pii of [id(4), id(7), 'signerUserId', 'userId']) expect(text).not.toContain(pii);
    const forbidden = new Set(
      FORBIDDEN_EVENT_PAYLOAD_FIELDS.map((f) => f.toLowerCase().replace(/[_-]/g, '')),
    );
    for (const f of snap.facts) {
      for (const k of Object.keys(f.dims))
        expect(forbidden.has(k.toLowerCase().replace(/[_-]/g, ''))).toBe(false);
    }
  });
});

describe('abonnements', () => {
  it('un consommateur nommé par événement consommé (58)', () => {
    const subscribed: string[] = [];
    const bus = {
      subscribe: (consumer: string) => void subscribed.push(consumer),
      publish: async () => ({ eventId: id(1) }),
    };
    const missing = registerM8Projections(bus as never, () => new InMemoryProjectionStore());
    expect(missing).toEqual([]);
    expect(subscribed).toEqual(M8_SUBSCRIPTIONS.map((s) => s.consumer));
    expect(subscribed).toHaveLength(M8_CONSUMED_EVENTS.length);
    expect(subscribed[0]).toBe(m8ConsumerName(M8_CONSUMED_EVENTS[0]!));
  });
});
