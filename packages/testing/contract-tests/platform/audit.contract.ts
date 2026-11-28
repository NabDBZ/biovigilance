/**
 * Contrat de `AuditService` (M0 §7.1.4 ; REQ-M0-018 à REQ-M0-023, REQ-M0-060).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { MASKED_VALUE, type EntityRef, type UUID } from '@biovigil/contracts';
import {
  errorText,
  expectBiovigilError,
  expectRejection,
  type PlatformContractFixture,
  type PlatformFixtureFactory,
} from './fixture.js';

/** Valeur « canari » synthétique : ne doit jamais apparaître en clair hors du déchiffrement. */
export const PII_CANARY = 'ZZ-CANARI-PII-7Q';

/** Suite de contrat de la piste d'audit. */
export function describeAuditContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — AuditService (contrat)`, () => {
    let f: PlatformContractFixture;
    const entity = (): EntityRef => ({
      module: f.regulatedEntity.module,
      type: f.regulatedEntity.type,
      id: randomUUID() as UUID,
    });
    const auditor = () => f.context(['qa']);

    beforeEach(async () => {
      f = await setup();
    });

    it('REQ-M0-020 : refuse un enregistrement hors transaction', async () => {
      const ctx = f.context(['pv_head']);
      await expectRejection(
        f.audit.record(ctx as Parameters<typeof f.audit.record>[0], {
          action: 'create',
          entity: entity(),
          after: { a: 1 },
        }),
      );
    });

    it('REQ-M0-021, REQ-M0-022 : chaîne les événements (seq croissant, prevHash = hash précédent) et vérifie la chaîne', async () => {
      const ctx = f.context(['pv_head']);
      const e = entity();
      const refs = [];
      refs.push(
        await f.transaction(ctx, (t) =>
          f.audit.record(t, { action: 'create', entity: e, after: { status: 'draft' } }),
        ),
      );
      refs.push(
        await f.transaction(ctx, (t) =>
          f.audit.record(t, {
            action: 'update',
            entity: e,
            before: { status: 'draft' },
            after: { status: 'final' },
            reason: 'Correction synthétique',
          }),
        ),
      );
      refs.push(
        await f.transaction(ctx, (t) =>
          f.audit.record(t, { action: 'status_change', entity: e, after: { status: 'closed' } }),
        ),
      );
      expect(refs[1]!.seq > refs[0]!.seq && refs[2]!.seq > refs[1]!.seq).toBe(true);
      for (const r of refs) expect(r.hash).toMatch(/^[0-9a-f]{64}$/);
      const history = await f.audit.history(auditor(), e);
      expect(history.map((h) => h.hash)).toEqual(refs.map((r) => r.hash));
      const all = await f.audit.query(auditor(), {}, { limit: 200 });
      const bySeq = new Map(all.items.map((i) => [i.seq, i]));
      for (const h of history) {
        const prev = bySeq.get((BigInt(h.seq) - 1n).toString());
        if (prev) expect(h.prevHash).toBe(prev.hash);
      }
      const verification = await f.audit.verifyChain();
      expect(verification.ok).toBe(true);
      expect(verification.firstBrokenSeq).toBeUndefined();
    });

    it('REQ-M0-022 : détecte une altération de la piste', async () => {
      const ctx = f.context(['pv_head']);
      const e = entity();
      await f.transaction(ctx, (t) =>
        f.audit.record(t, { action: 'create', entity: e, after: { v: 1 } }),
      );
      const target = await f.transaction(ctx, (t) =>
        f.audit.record(t, { action: 'status_change', entity: e, after: { v: 2 } }),
      );
      await f.transaction(ctx, (t) =>
        f.audit.record(t, { action: 'status_change', entity: e, after: { v: 3 } }),
      );
      await f.tamperAudit(target.seq);
      const verification = await f.audit.verifyChain();
      expect(verification.ok).toBe(false);
      expect(verification.firstBrokenSeq).toBe(target.seq.toString());
    });

    it('REQ-M0-018 : exige un motif pour modifier une entité réglementée', async () => {
      const ctx = f.context(['pv_head']);
      await expectBiovigilError(
        f.transaction(ctx, (t) =>
          f.audit.record(t, {
            action: 'update',
            entity: entity(),
            before: { v: 1 },
            after: { v: 2 },
          }),
        ),
        'REASON_REQUIRED',
      );
      await expectBiovigilError(
        f.transaction(ctx, (t) =>
          f.audit.record(t, { action: 'soft_delete', entity: entity(), reason: '   ' }),
        ),
        'REASON_REQUIRED',
      );
    });

    it('REQ-M0-060 : masque les PII dans les vues et ne les expose jamais en clair', async () => {
      const ctx = f.context(['pv_head']);
      const e = entity();
      const after: Record<string, unknown> = { status: 'draft' };
      let node = after;
      const segs = f.regulatedEntity.piiPath.replace(/^\$\.?/, '').split('.');
      segs.forEach((s, i) => {
        if (i === segs.length - 1) node[s] = PII_CANARY;
        else node = (node[s] = {}) as Record<string, unknown>;
      });
      await f.transaction(ctx, (t) =>
        f.audit.record(t, { action: 'create', entity: e, after: after as never }),
      );
      const history = await f.audit.history(auditor(), e);
      expect(JSON.stringify(history)).not.toContain(PII_CANARY);
      const change = history[0]!.changes.find((c) => c.path === segs.join('.'));
      expect(change?.after).toBe(MASKED_VALUE);
      expect(history[0]!.changes.find((c) => c.path === 'status')?.after).toBe('draft');
    });

    it("n'écrit rien si la transaction est annulée", async () => {
      const ctx = f.context(['pv_head']);
      const e = entity();
      await expectRejection(
        f.transaction(ctx, async (t) => {
          await f.audit.record(t, { action: 'create', entity: e, after: { v: 1 } });
          throw new Error('annulation synthétique');
        }),
      );
      expect(await f.audit.history(auditor(), e)).toEqual([]);
      expect((await f.audit.verifyChain()).ok).toBe(true);
    });

    it('pagine la consultation par curseur', async () => {
      const ctx = f.context(['pv_head']);
      const e = entity();
      for (let i = 0; i < 3; i++) {
        await f.transaction(ctx, (t) =>
          f.audit.record(t, { action: 'status_change', entity: e, after: { i } }),
        );
      }
      const p1 = await f.audit.query(auditor(), { entity: e }, { limit: 2 });
      expect(p1.items).toHaveLength(2);
      expect(p1.nextCursor).toBeDefined();
      const p2 = await f.audit.query(
        auditor(),
        { entity: e },
        { limit: 2, cursor: p1.nextCursor! },
      );
      expect(p2.items).toHaveLength(1);
      expect(p2.nextCursor).toBeUndefined();
    });

    it('refuse la consultation sans `core.audit.read`', async () => {
      await expectBiovigilError(
        f.audit.query(f.context(['executive_reader']), {}, {}),
        'FORBIDDEN',
      );
    });

    it('refuse des métadonnées qui portent un champ de PII, sans en renvoyer la valeur', async () => {
      const ctx = f.context(['pv_head']);
      const err = await expectRejection(
        f.transaction(ctx, (t) =>
          f.audit.record(t, {
            action: 'export',
            entity: entity(),
            metadata: { patientName: PII_CANARY },
          }),
        ),
      );
      expect(errorText(err)).not.toContain(PII_CANARY);
    });

    it("REQ-M0-023 : journalise l'export d'inspection", async () => {
      const ctx = f.context(['qa']);
      const { exportId } = await f.audit.exportForInspection(ctx, {}, 'jsonl');
      expect(exportId).toMatch(/^[0-9a-f-]{36}$/);
      const page = await f.audit.query(ctx, { actions: ['export'] }, { limit: 200 });
      expect(page.items.some((i) => i.entity.id === exportId)).toBe(true);
      await expectBiovigilError(
        f.audit.exportForInspection(f.context(['pv_specialist']), {}, 'csv'),
        'FORBIDDEN',
      );
    });
  });
}
