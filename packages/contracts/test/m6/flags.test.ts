import { describe, expect, it } from 'vitest';
import { featureFlagIssues } from '../../src/manifest.js';
import {
  M6_CONTRACT_MANIFEST,
  M6_FEATURE_FLAGS,
  M6_ROUTES,
  m6BoardItemSchema,
  m6TransmissionAssistanceSchema,
} from '../../src/m6/index.js';

describe('M6-02 compléments : indicateurs, tableau de suivi, assistance', () => {
  it('REQ-M6-018 tous les indicateurs sont valides et prudents (false) ; QO-27, QO-52, QO-58 tracées', () => {
    expect(featureFlagIssues('m6', M6_FEATURE_FLAGS)).toEqual([]);
    expect(M6_FEATURE_FLAGS.every((f) => f.prudentDefault === false)).toBe(true);
    const qos = new Set(M6_FEATURE_FLAGS.map((f) => f.openQuestion));
    for (const q of ['QO-27', 'QO-52', 'QO-58']) expect(qos.has(q)).toBe(true);
    expect(M6_CONTRACT_MANIFEST.featureFlags).toHaveLength(M6_FEATURE_FLAGS.length);
  });

  it('nouvelles routes déclarées', () => {
    const ops = M6_ROUTES.map((r) => r.operationId);
    for (const op of [
      'm6GetBoard',
      'm6GetTransmissionAssistance',
      'm6ListRepVersions',
      'm6CreatePackageSignChallenge',
    ]) {
      expect(ops).toContain(op);
    }
  });

  it('élément de tableau : échéance nullable, prochaine action typée', () => {
    const base = {
      kind: 'transmission',
      id: '019acb00-0000-7000-9000-000000000001',
      label: 'p123456',
      status: 'manual_pending',
      dueAt: null,
      owner: { role: 'regulatory_affairs' },
      nextAction: 'record_proof',
      href: '/submissions/transmissions/x',
    };
    expect(m6BoardItemSchema.safeParse(base).success).toBe(true);
    expect(m6BoardItemSchema.safeParse({ ...base, nextAction: 'invent' }).success).toBe(false);
  });

  it('REQ-M6-024 assistance sans destinataire configuré par défaut', () => {
    const r = m6TransmissionAssistanceSchema.safeParse({
      transmissionId: '019acb00-0000-7000-9000-000000000001',
      channel: 'fax',
      kind: 'fax',
      automated: false,
      recipients: [],
      checklist: [{ key: 'cover_page', done: false }],
      acceptedProofKinds: ['fax_report'],
    });
    expect(r.success).toBe(true);
  });
});
