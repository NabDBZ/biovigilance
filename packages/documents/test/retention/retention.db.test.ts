/**
 * Conservation, gels juridiques et destruction contrôlée (M0-29 ; REQ-M0-048, REQ-M0-061) sur une
 * base PostgreSQL jetable : admissibilité, gels (portée nommée ou par entité, levée motivée),
 * demande, double approbation signée (AQ, séparation des tâches), exécution (purge, effacement du
 * contenu malgré la garde d'immuabilité, effacement cryptographique, index, certificat).
 * Données synthétiques seulement.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EntityRef, UUID } from '@biovigil/contracts';
import {
  DISPOSAL_ENTITY_TYPE,
  PrismaRetentionService,
  disposalEligibility,
} from '../../src/retention/index.js';
import {
  NODE_CODE,
  PERMANENT_NODE_CODE,
  SHORT_NODE_CODE,
  createDocEnv,
  ctxOf,
  errorCodeOf,
  hasDatabase,
  signSnapshot,
  sopContent,
  type DocEnv,
} from '../support/db-env.js';

describe('disposalEligibility (REQ-M0-048)', () => {
  const now = new Date('2030-01-01T00:00:00Z');
  const past = new Date('2029-01-01T00:00:00Z');
  const doc = { retentionUntil: past, legalHold: false, lifecycle: 'active' };
  const cls = { endAction: 'destroy' };

  it('admissible seulement après l’échéance, sans gel, document actif, classe non permanente', () => {
    expect(disposalEligibility(doc, cls, now)).toEqual({ eligible: true });
    expect(disposalEligibility({ ...doc, legalHold: true }, cls, now)).toEqual({
      eligible: false,
      reason: 'legal_hold',
    });
    expect(disposalEligibility({ ...doc, lifecycle: 'disposed' }, cls, now)).toMatchObject({
      reason: 'not_active',
    });
    expect(disposalEligibility({ ...doc, lifecycle: 'pending_disposal' }, cls, now)).toMatchObject({
      reason: 'not_active',
    });
    expect(disposalEligibility({ ...doc, lifecycle: 'pending_disposal' }, cls, now, true)).toEqual({
      eligible: true,
    });
    expect(disposalEligibility(doc, { endAction: 'keep_permanent' }, now)).toMatchObject({
      reason: 'permanent_class',
    });
    expect(disposalEligibility({ ...doc, retentionUntil: null }, null, now)).toMatchObject({
      reason: 'indefinite_retention',
    });
    expect(
      disposalEligibility({ ...doc, retentionUntil: new Date('2031-01-01T00:00:00Z') }, cls, now),
    ).toMatchObject({ reason: 'period_not_elapsed' });
  });
});

describe.skipIf(!hasDatabase)('REQ-M0-048 REQ-M0-061 : gels et destruction (PostgreSQL)', () => {
  let env: DocEnv;
  let retention: PrismaRetentionService;
  const destroyed: { scope: EntityRef; disposalId: string }[] = [];
  // Deux ans après la création : les documents de la classe d'un an sont échus.
  const later = () => new Date(Date.now() + 2 * 365 * 86_400_000);
  const ids: Record<string, UUID> = {};

  beforeAll(async () => {
    env = await createDocEnv('ret', { auditTable: true });
    retention = new PrismaRetentionService({
      db: env.prisma,
      audit: env.audit,
      events: env.events,
      authz: env.authz,
      repository: env.repository,
      files: env.store,
      keys: {
        destroy: async (scope, disposalId) => {
          destroyed.push({ scope, disposalId });
          return true;
        },
      },
      now: later,
    });
    ids.requester = await env.user('regulatory_affairs');
    ids.head = await env.user('pv_head');
    ids.qa = await env.user('qa');
    ids.executor = await env.user('regulatory_affairs');
  });

  afterAll(async () => {
    await env?.close();
  });

  const create = async (title: string, code: string, extra: Record<string, unknown> = {}) =>
    env.repository.create(ctxOf(ids.requester!), {
      type: 'evidence',
      title,
      module: 'm0',
      language: 'fr',
      classificationCode: code,
      source: { kind: 'generated', tiptapJson: sopContent(`Contenu fictif ${title}.`) },
      ...extra,
    } as never);

  it('gels juridiques : portée par documents ou par entité, documents gelés, levée motivée, gel restant', async () => {
    const ctx = ctxOf(ids.requester!);
    const a = await create('Gelé A', SHORT_NODE_CODE, {
      links: [{ entity: { module: 'm0', type: 'product', id: env.fx.productId } }],
    });
    const b = await create('Gelé B', SHORT_NODE_CODE);
    ids.heldA = a.id;
    env.authz.deny('core.legal_hold.manage', ids.requester!);
    expect(
      await errorCodeOf(
        retention.placeLegalHold(ctx, { reason: 'x', scope: { documentIds: [b.id] } }),
      ),
    ).toBe('FORBIDDEN');
    env.authz.reset();
    expect(
      await errorCodeOf(
        retention.placeLegalHold(ctx, {
          reason: 'Litige fictif',
          scope: { documentIds: ['0190b000-0000-7000-8000-00000000dead' as UUID] },
        }),
      ),
    ).toBe('NOT_FOUND');
    const byEntity = await retention.placeLegalHold(ctx, {
      reason: 'Litige fictif sur le produit',
      scope: { entity: { module: 'm0', type: 'product', id: env.fx.productId as UUID } },
    });
    const byDoc = await retention.placeLegalHold(ctx, {
      reason: 'Inspection fictive',
      scope: { documentIds: [a.id, b.id] },
    });
    expect(byDoc).toMatchObject({ reason: 'Inspection fictive', placedBy: ids.requester });
    expect(env.events.published.at(-1)).toMatchObject({
      name: 'core.document.legal_hold_changed',
      payload: { placed: true },
    });
    expect((await env.repository.get(ctx, a.id)).legalHold).toBe(true);
    expect(await retention.listLegalHolds(ctx)).toHaveLength(2);
    // Gel juridique : destruction impossible.
    await expect(
      retention.requestDisposal(ctx, { documentIds: [a.id], justification: 'Fin fictive' }),
    ).rejects.toMatchObject({ code: 'RETENTION_HOLD', i18nKey: 'errors.retention.legal_hold' });
    expect(await errorCodeOf(retention.releaseLegalHold(ctx, byDoc.id, ' '))).toBe(
      'REASON_REQUIRED',
    );
    expect(
      await errorCodeOf(
        retention.releaseLegalHold(ctx, '0190b000-0000-7000-8000-00000000dead' as UUID, 'Fin'),
      ),
    ).toBe('NOT_FOUND');
    const released = await retention.releaseLegalHold(ctx, byDoc.id, 'Inspection close');
    expect(released).toMatchObject({ releasedBy: ids.requester, releasedAt: expect.any(String) });
    // A reste gelé par le gel sur l'entité ; B est libéré.
    expect((await env.repository.get(ctx, a.id)).legalHold).toBe(true);
    expect((await env.repository.get(ctx, b.id)).legalHold).toBe(false);
    expect(await errorCodeOf(retention.releaseLegalHold(ctx, byDoc.id, 'Encore'))).toBe(
      'INVALID_STATE',
    );
    await retention.releaseLegalHold(ctx, byEntity.id, 'Litige réglé');
    expect((await env.repository.get(ctx, a.id)).legalHold).toBe(false);
  });

  it('demande de destruction : documents admissibles seulement (échéance, classe permanente, inconnu)', async () => {
    const ctx = ctxOf(ids.requester!);
    const permanent = await create('Permanent', PERMANENT_NODE_CODE);
    const recent = await create('Récent', NODE_CODE);
    await expect(
      retention.requestDisposal(ctx, { documentIds: [permanent.id], justification: 'Fin' }),
    ).rejects.toMatchObject({ code: 'RETENTION_HOLD', details: { number: permanent.number } });
    await expect(
      retention.requestDisposal(ctx, { documentIds: [recent.id], justification: 'Fin' }),
    ).rejects.toMatchObject({
      code: 'RETENTION_HOLD',
      i18nKey: 'errors.retention.period_not_elapsed',
    });
    expect(
      await errorCodeOf(
        retention.requestDisposal(ctx, {
          documentIds: ['0190b000-0000-7000-8000-00000000dead' as UUID],
          justification: 'Fin',
        }),
      ),
    ).toBe('NOT_FOUND');
    const eligible = await retention.eligibleDocuments(ctx);
    const numbers = eligible.map((e) => e.number);
    expect(numbers).not.toContain(permanent.number);
    expect(numbers).not.toContain(recent.number);
    expect(eligible.every((e) => e.retentionClass === 'QA_SHORT_1Y')).toBe(true);
  });

  it('REQ-M0-061 : demande, double approbation signée (AQ, demandeur exclu), exécution, certificat', async () => {
    const ctx = ctxOf(ids.requester!);
    const gen = await create('À détruire', SHORT_NODE_CODE);
    const file = await env.store.put(ctx, {
      bytes: new TextEncoder().encode('%PDF-1.7 fictif'),
      mime: 'application/pdf',
      filename: 'fictif.pdf',
    });
    const upl = await create('Déposé à détruire', SHORT_NODE_CODE, {
      source: { kind: 'upload', fileId: file.fileId },
    });
    // Brouillon révisé : son contenu est effacé à l'exécution.
    await env.repository.updateContent(ctx, gen.currentVersion.id, {
      tiptapJson: sopContent('Texte fictif à effacer.'),
      revision: 0,
    });
    const request = await retention.requestDisposal(ctx, {
      documentIds: [gen.id, upl.id, gen.id],
      justification: 'Fin de conservation fictive',
    });
    expect(request).toMatchObject({ status: 'proposed', documentIds: [gen.id, upl.id] });
    expect(request.number).toMatch(/^BIO-DSP-\d{4}-\d+$/);
    expect((await env.repository.get(ctx, gen.id)).lifecycle).toBe('pending_disposal');
    const list = await retention.listDisposals(ctx, { limit: 1 });
    expect(list.items.map((d) => d.id)).toEqual([request.id]);

    const entity = { module: 'm0' as const, type: DISPOSAL_ENTITY_TYPE, id: request.id };
    const sig = (signerId: UUID, meaning: 'approved' | 'witnessed' | 'reviewed' = 'approved') =>
      signSnapshot(env.prisma, { entity, signerId, meaning });

    expect(
      await errorCodeOf(
        retention.executeDisposal(ctxOf(ids.executor!), request.id, await sig(ids.executor!)),
      ),
    ).toBe('INVALID_STATE');
    await expect(
      retention.approveDisposal(ctx, request.id, await sig(ids.requester!)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', i18nKey: 'errors.sod.requester_cannot_approve' });
    expect(
      await errorCodeOf(
        retention.approveDisposal(
          ctxOf(ids.head!),
          '0190b000-0000-7000-8000-00000000dead' as UUID,
          await sig(ids.head!),
        ),
      ),
    ).toBe('NOT_FOUND');
    expect(
      await errorCodeOf(
        retention.approveDisposal(ctxOf(ids.head!), request.id, await sig(ids.head!, 'reviewed')),
      ),
    ).toBe('VALIDATION');
    expect(
      await errorCodeOf(
        retention.approveDisposal(ctxOf(ids.head!), request.id, await sig(ids.qa!)),
      ),
    ).toBe('FORBIDDEN');
    const invalidated = await signSnapshot(env.prisma, {
      entity,
      signerId: ids.head!,
      meaning: 'approved',
      invalidated: true,
    });
    expect(
      await errorCodeOf(retention.approveDisposal(ctxOf(ids.head!), request.id, invalidated)),
    ).toBe('VALIDATION');

    const first = await retention.approveDisposal(
      ctxOf(ids.head!),
      request.id,
      await sig(ids.head!),
    );
    expect(first.status).toBe('under_review');
    expect(
      await errorCodeOf(
        retention.approveDisposal(ctxOf(ids.head!), request.id, await sig(ids.head!)),
      ),
    ).toBe('CONFLICT');
    const second = await retention.approveDisposal(ctxOf(ids.qa!), request.id, await sig(ids.qa!));
    expect(second.status).toBe('approved');
    expect(
      await errorCodeOf(retention.approveDisposal(ctxOf(ids.qa!), request.id, await sig(ids.qa!))),
    ).toBe('INVALID_STATE');

    const done = await retention.executeDisposal(
      ctxOf(ids.executor!),
      request.id,
      await sig(ids.executor!, 'witnessed'),
    );
    expect(done).toMatchObject({ status: 'executed', executedAt: expect.any(String) });
    expect(done.certificateDocumentId).toBeDefined();
    const versions = await env.prisma.documentVersion.findMany({
      where: { documentId: { in: [gen.id, upl.id] } },
    });
    expect(versions.every((v) => v.contentRef === null && v.frozenContent === null)).toBe(true);
    const docs = await env.prisma.document.findMany({ where: { id: { in: [gen.id, upl.id] } } });
    expect(docs.map((d) => d.lifecycle)).toEqual(['disposed', 'disposed']);
    expect(
      (await env.prisma.fileObject.findUniqueOrThrow({ where: { id: file.fileId } })).purgedAt,
    ).not.toBeNull();
    expect(destroyed.map((d) => d.scope.id).sort()).toEqual([gen.id, upl.id].sort());
    const entries = await env.prisma.searchEntry.findMany({
      where: { sourceId: { in: [gen.id, upl.id] } },
    });
    expect(entries.every((e) => e.deletedAt !== null && e.body === '')).toBe(true);
    const cert = await env.repository.get(ctx, done.certificateDocumentId!);
    expect(cert).toMatchObject({ type: 'certificate', classificationCode: SHORT_NODE_CODE });
    const certContent = await env.repository.getContent(ctx, cert.currentVersion.id);
    expect(JSON.stringify(certContent.tiptapJson)).toContain(gen.number);
    expect(env.events.published.at(-1)).toMatchObject({
      name: 'core.retention.disposal_executed',
      payload: { disposalId: request.id, certificateDocumentId: cert.id },
    });
    // Un document détruit ne peut être gelé.
    expect(
      await errorCodeOf(
        retention.placeLegalHold(ctx, { reason: 'Trop tard', scope: { documentIds: [gen.id] } }),
      ),
    ).toBe('INVALID_STATE');
    // Hors exécution de destruction, la garde refuse toujours l'effacement d'une version figée.
    await expect(
      env.prisma.documentVersion.update({
        where: { id: cert.currentVersion.id },
        data: { version: '9.9' },
      }),
    ).rejects.toThrow(/BIOVIGIL_IMMUTABLE/);
  });

  it('exécution : demande inconnue (NOT_FOUND) ; autorisation exigée', async () => {
    const ctx = ctxOf(ids.executor!);
    expect(
      await errorCodeOf(
        retention.executeDisposal(
          ctx,
          '0190b000-0000-7000-8000-00000000dead' as UUID,
          '0190b000-0000-7000-8000-00000000beef' as UUID,
        ),
      ),
    ).toBe('NOT_FOUND');
    env.authz.deny('core.disposal.request', ids.executor!);
    expect(await errorCodeOf(retention.eligibleDocuments(ctx))).toBe('FORBIDDEN');
    expect(await errorCodeOf(retention.listDisposals(ctx))).toBe('FORBIDDEN');
    env.authz.reset();
  });
});
