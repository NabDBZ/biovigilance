/**
 * Cycle de vie des versions (M0-24) sur une base PostgreSQL jetable : gel et hachage à la revue,
 * contrôles (commentaires, suggestions, champs fusionnés, plan), ordre et assignation des
 * signatures, désignations, hachage signé, approbation, rejet et retrait avec invalidation,
 * échec de rendu, verrou et remplacement, soumission (M6), retrait (AQ) ; échéances
 * `CORE_SIGNATURE_STEP` ; `PrismaDocumentService`. Données synthétiques seulement.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RegulatoryRole, TxClient, UUID } from '@biovigil/contracts';
import { PrismaDocumentService } from '../../src/lifecycle/service.js';
import type { MergeFieldRegistry } from '../../src/merge/registry.js';
import {
  NODE_CODE,
  createDocEnv,
  ctxOf,
  errorCodeOf,
  hasDatabase,
  signVersion,
  sopContent,
  type DocEnv,
} from '../support/db-env.js';

/** Service d'échéances espion (sous-ensemble utilisé par le cycle de vie). */
class FakeDeadlines {
  readonly scheduled: { rule: string; entityId: string; owner: unknown }[] = [];
  readonly met: { id: string; kind: string }[] = [];
  async schedule(_ctx: unknown, input: { rule: string; entity: { id: string }; owner: unknown }) {
    this.scheduled.push({ rule: input.rule, entityId: input.entity.id, owner: input.owner });
    return { id: `d-${this.scheduled.length}` };
  }
  async listForEntity(entity: { id: string }) {
    return this.scheduled
      .map((s, i) => ({ ...s, id: `d-${i + 1}` }))
      .filter((s) => s.entityId === entity.id)
      .map((s) => ({
        id: s.id,
        rule: s.rule,
        status: this.met.some((m) => m.id === s.id) ? 'met' : 'open',
      }));
  }
  async markMet(_ctx: unknown, id: string, evidence: { kind: string }) {
    this.met.push({ id, kind: evidence.kind });
  }
}

describe.skipIf(!hasDatabase)(
  'REQ-M0-027 REQ-M0-030 : cycle de vie et signatures (PostgreSQL)',
  () => {
    let env: DocEnv;
    let service: PrismaDocumentService;
    const deadlines = new FakeDeadlines();
    const designations = new Map<string, Set<RegulatoryRole>>();
    const mergeValues: Record<string, string | null> = {
      'product.brandName': 'Bio-Produit fictif',
    };
    const merge = {
      async resolve(_ctx: unknown, input: { keys: string[] }) {
        const snapshot: Record<string, { value: string | null }> = {};
        for (const k of input.keys) if (mergeValues[k]) snapshot[k] = { value: mergeValues[k] };
        return { snapshot, unresolved: input.keys.filter((k) => !mergeValues[k]) };
      },
    } as unknown as MergeFieldRegistry;
    const ids: Record<string, UUID> = {};

    beforeAll(async () => {
      env = await createDocEnv('life', {
        lifecycle: {
          deadlines: deadlines as never,
          merge,
          designations: {
            designationsOf: async (userId: string) => designations.get(userId) ?? new Set(),
          },
        },
      });
      service = new PrismaDocumentService(env.repository, env.lifecycle);
      ids.writer = await env.user('pv_specialist');
      ids.qa = await env.user('qa');
      ids.qa2 = await env.user('qa');
      ids.head = await env.user('pv_head');
      ids.other = await env.user('pv_specialist');
      ids.service = await env.user();
    });

    afterAll(async () => {
      await env?.close();
    });

    async function createSop(title: string, extra: Record<string, unknown> = {}, body?: unknown) {
      return service.create(ctxOf(ids.writer!), {
        type: 'sop',
        title,
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        links: [{ entity: { module: 'm0', type: 'product', id: env.fx.productId as UUID } }],
        source: { kind: 'generated', tiptapJson: body ?? sopContent(`Contenu fictif ${title}.`) },
        ...extra,
      } as never);
    }

    async function submitted(title: string) {
      const doc = await createSop(title);
      const view = await service.submitForReview(ctxOf(ids.writer!), doc.currentVersion.id);
      return { doc, versionId: doc.currentVersion.id, view };
    }

    async function approvedVersion(title: string) {
      const s = await submitted(title);
      await signVersion(env, { signerId: ids.qa!, versionId: s.versionId, meaning: 'reviewed' });
      await signVersion(env, { signerId: ids.head!, versionId: s.versionId, meaning: 'approved' });
      return s;
    }

    const complete = (versionId: UUID) =>
      env.prisma.$transaction((tx) =>
        env.lifecycle.completeSigning(
          { ...ctxOf(ids.service!, 'system'), tx: tx as unknown as TxClient },
          versionId,
          { pdfaFileId: 'synthetique' },
        ),
      );

    it('soumission en revue : gel, hachage SHA-256, instantané des champs, échéance par étape, index', async () => {
      const field = {
        type: 'paragraph',
        content: [{ type: 'mergeField', attrs: { key: 'product.brandName' } }],
      };
      const doc = await createSop('Champs', {}, sopContent('Texte fictif.', [field]));
      const before = deadlines.scheduled.length;
      const view = await service.submitForReview(ctxOf(ids.writer!), doc.currentVersion.id);
      expect(view.status).toBe('in_review');
      expect(view.hashSha256).toMatch(/^[0-9a-f]{64}$/);
      const row = await env.prisma.documentVersion.findUniqueOrThrow({ where: { id: view.id } });
      expect(row.mergeSnapshot).toEqual({ 'product.brandName': { value: 'Bio-Produit fictif' } });
      expect(row.frozenContent).toEqual(row.contentRef);
      expect(deadlines.scheduled.slice(before)).toEqual([
        expect.objectContaining({ rule: 'CORE_SIGNATURE_STEP', owner: { role: 'qa' } }),
        expect.objectContaining({ rule: 'CORE_SIGNATURE_STEP', owner: { role: 'pv_head' } }),
      ]);
      expect(env.events.published.at(-1)).toMatchObject({
        name: 'core.document_version.status_changed',
        payload: { from: 'draft', to: 'in_review', hashSha256: view.hashSha256 },
      });
      const content = await service.repository.getContent(ctxOf(ids.writer!), view.id);
      expect(content.mergeSnapshot).toEqual({
        'product.brandName': { value: 'Bio-Produit fictif' },
      });
      // Une seconde soumission : transition refusée.
      expect(await errorCodeOf(service.submitForReview(ctxOf(ids.writer!), view.id))).toBe(
        'INVALID_STATE',
      );
    });

    it('soumission refusée : commentaire ouvert, suggestion, champ non résolu, plan incomplet, droit d’édition', async () => {
      const ctx = ctxOf(ids.writer!);
      const withComment = await createSop('Commentaire');
      await env.prisma.documentComment.create({
        data: {
          documentVersionId: withComment.currentVersion.id,
          threadId: '0190b000-0000-7000-8000-0000000000c1',
          authorId: ids.qa!,
          body: 'Remarque fictive',
        },
      });
      expect(await errorCodeOf(service.submitForReview(ctx, withComment.currentVersion.id))).toBe(
        'VALIDATION',
      );
      const suggestion = await createSop(
        'Suggestion',
        {},
        {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'ajout', marks: [{ type: 'insertion' }] }],
            },
          ],
        },
      );
      await expect(
        service.submitForReview(ctx, suggestion.currentVersion.id),
      ).rejects.toMatchObject({ code: 'VALIDATION', details: { count: 1 } });
      const unresolved = await createSop(
        'Inconnu',
        {},
        sopContent('x', [
          { type: 'paragraph', content: [{ type: 'mergeField', attrs: { key: 'org.legalName' } }] },
        ]),
      );
      await expect(
        service.submitForReview(ctx, unresolved.currentVersion.id),
      ).rejects.toMatchObject({ code: 'VALIDATION', details: { keys: ['org.legalName'] } });
      const noApprover = await createSop('Sans approbateur', {
        signaturePlanOverride: [{ order: 1, meaning: 'reviewed', assigneeRole: 'qa' }],
      });
      await expect(
        service.submitForReview(ctx, noApprover.currentVersion.id),
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        i18nKey: 'core.documents.errors.signaturePlanIncomplete',
      });
      env.authz.deny('core.document.edit', ids.writer!);
      expect(await errorCodeOf(service.submitForReview(ctx, noApprover.currentVersion.id))).toBe(
        'FORBIDDEN',
      );
      env.authz.reset();
    });

    it('sans registre de champs fusionnés, un document avec des champs ne peut être soumis', async () => {
      const { DocumentLifecycle } = await import('../../src/lifecycle/lifecycle.js');
      const bare = new DocumentLifecycle({ repository: env.repository });
      const doc = await createSop(
        'Sans registre',
        {},
        sopContent('x', [
          {
            type: 'paragraph',
            content: [{ type: 'mergeField', attrs: { key: 'product.brandName' } }],
          },
        ]),
      );
      expect(
        await errorCodeOf(bare.submitForReview(ctxOf(ids.writer!), doc.currentVersion.id)),
      ).toBe('VALIDATION');
    });

    it('document déposé : le hachage couvre l’empreinte du fichier ; fichier purgé refusé', async () => {
      const ctx = ctxOf(ids.writer!);
      const file = await env.store.put(ctx, {
        bytes: new TextEncoder().encode('%PDF-1.7 fictif'),
        mime: 'application/pdf',
        filename: 'fictif.pdf',
      });
      const doc = await service.create(ctx, {
        type: 'sop',
        title: 'Déposé',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'upload', fileId: file.fileId },
      });
      const view = await service.submitForReview(ctx, doc.currentVersion.id);
      expect(view.hashSha256).toMatch(/^[0-9a-f]{64}$/);
      const purged = await env.store.put(ctx, {
        bytes: new TextEncoder().encode('%PDF-1.7 purgé'),
        mime: 'application/pdf',
        filename: 'purge.pdf',
      });
      const doc2 = await service.create(ctx, {
        type: 'sop',
        title: 'Déposé purgé',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'upload', fileId: purged.fileId },
      });
      await env.prisma.fileObject.update({
        where: { id: purged.fileId },
        data: { purgedAt: new Date() },
      });
      expect(await errorCodeOf(service.submitForReview(ctx, doc2.currentVersion.id))).toBe(
        'INVALID_STATE',
      );
    });

    it('contrôle de signature : état, signataire humain, ordre des significations, assignation, permission', async () => {
      const draft = await createSop('Brouillon');
      expect(
        await errorCodeOf(
          env.lifecycle.assertCanSign(ctxOf(ids.qa!), draft.currentVersion.id, 'reviewed'),
        ),
      ).toBe('INVALID_STATE');
      const { versionId } = await submitted('Ordre');
      expect(
        await errorCodeOf(
          env.lifecycle.assertCanSign(ctxOf(ids.service!, 'service'), versionId, 'reviewed'),
        ),
      ).toBe('FORBIDDEN');
      await expect(
        env.lifecycle.assertCanSign(ctxOf(ids.head!), versionId, 'approved'),
      ).rejects.toMatchObject({
        code: 'INVALID_STATE',
        i18nKey: 'core.documents.errors.previousStepsPending',
      });
      expect(
        await errorCodeOf(env.lifecycle.assertCanSign(ctxOf(ids.other!), versionId, 'reviewed')),
      ).toBe('FORBIDDEN');
      env.authz.deny('core.document.review', ids.qa!);
      expect(
        await errorCodeOf(env.lifecycle.assertCanSign(ctxOf(ids.qa!), versionId, 'reviewed')),
      ).toBe('FORBIDDEN');
      env.authz.reset();
      const ok = await env.lifecycle.assertCanSign(ctxOf(ids.qa!), versionId, 'reviewed');
      expect(ok).toMatchObject({ order: 1, targetHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
      // Un même utilisateur ne signe pas deux fois la même signification (minSigners distincts).
      await signVersion(env, { signerId: ids.qa!, versionId, meaning: 'reviewed' });
      expect(
        await errorCodeOf(env.lifecycle.assertCanSign(ctxOf(ids.qa!), versionId, 'reviewed')),
      ).toBe('FORBIDDEN');
    });

    it('désignation réglementaire exigée par une étape (rôle + désignation)', async () => {
      const doc = await createSop('Désignation', {
        signaturePlanOverride: [{ order: 1, meaning: 'approved', assigneeRole: 'pv_head+@rp' }],
      });
      const v = doc.currentVersion.id;
      await service.submitForReview(ctxOf(ids.writer!), v);
      expect(await errorCodeOf(env.lifecycle.assertCanSign(ctxOf(ids.head!), v, 'approved'))).toBe(
        'FORBIDDEN',
      );
      designations.set(ids.head!, new Set(['rp']));
      const r = await signVersion(env, { signerId: ids.head!, versionId: v, meaning: 'approved' });
      expect(r.view?.status).toBe('approved');
    });

    it('REQ-M0-027 : signature apposée — hachage différent, signataire différent, signature inconnue ou invalidée', async () => {
      const { versionId } = await submitted('Hachage');
      await expect(
        signVersion(env, {
          signerId: ids.qa!,
          versionId,
          meaning: 'reviewed',
          signedHash: 'f'.repeat(64),
        }),
      ).rejects.toMatchObject({ code: 'HASH_MISMATCH' });
      await expect(
        signVersion(env, {
          signerId: ids.qa!,
          actorId: ids.qa2!,
          versionId,
          meaning: 'reviewed',
        }),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
        i18nKey: 'core.documents.errors.signerMismatch',
      });
      // Transactions annulées : aucune signature enregistrée.
      expect(await env.prisma.signature.count({ where: { documentVersionId: versionId } })).toBe(0);
      await expect(
        env.prisma.$transaction((tx) =>
          env.lifecycle.onSignatureApplied(
            { ...ctxOf(ids.qa!), tx: tx as unknown as TxClient },
            versionId,
            '0190b000-0000-7000-8000-00000000dead' as UUID,
          ),
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      const { signatureId } = await signVersion(env, {
        signerId: ids.qa!,
        versionId,
        meaning: 'reviewed',
        outsidePlan: true,
      });
      await env.prisma.signature.update({
        where: { id: signatureId },
        data: { invalidatedAt: new Date(), invalidationReason: 'Test fictif' },
      });
      await expect(
        env.prisma.$transaction((tx) =>
          env.lifecycle.onSignatureApplied(
            { ...ctxOf(ids.qa!), tx: tx as unknown as TxClient },
            versionId,
            signatureId,
          ),
        ),
      ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    });

    it('dernière signature : approved, crochet onApproved, échéances marquées respectées', async () => {
      const { versionId } = await submitted('Approbation');
      const r1 = await signVersion(env, { signerId: ids.qa!, versionId, meaning: 'reviewed' });
      expect(r1.view?.status).toBe('in_review');
      expect(r1.view?.steps.map((s) => s.status)).toEqual(['signed', 'pending']);
      const metBefore = deadlines.met.length;
      const r2 = await signVersion(env, { signerId: ids.head!, versionId, meaning: 'approved' });
      expect(r2.view?.status).toBe('approved');
      expect(r2.view?.signatures).toHaveLength(2);
      expect(env.approved).toContain(versionId);
      expect(deadlines.met.length - metBefore).toBe(1);
      expect(deadlines.met.at(-1)).toMatchObject({ kind: 'document_signed' });
      const audit = env.audit.records.map((r) => r.input);
      expect(audit.at(-1)).toMatchObject({
        action: 'status_change',
        after: { status: 'approved' },
        approvedBy: ids.head,
      });
    });

    it('REQ-M0-030 : rejet motivé par le réviseur — retour au brouillon, signatures invalidées, étape refusée', async () => {
      const { versionId } = await submitted('Rejet');
      await signVersion(env, { signerId: ids.qa!, versionId, meaning: 'reviewed' });
      expect(await errorCodeOf(service.reject(ctxOf(ids.head!), versionId, '  '))).toBe(
        'REASON_REQUIRED',
      );
      expect(await errorCodeOf(service.reject(ctxOf(ids.other!), versionId, 'Motif'))).toBe(
        'FORBIDDEN',
      );
      const view = await service.reject(ctxOf(ids.head!), versionId, 'Contenu incomplet fictif');
      expect(view.status).toBe('draft');
      expect(view.hashSha256).toBeUndefined();
      expect(view.steps.map((s) => s.status)).toEqual(['pending', 'declined']);
      expect(view.signatures.every((s) => s.invalidatedAt)).toBe(true);
      expect(env.events.names()).toContain('core.signature.invalidated');
      expect(env.audit.records.at(-1)!.input).toMatchObject({
        reason: 'Contenu incomplet fictif',
        metadata: { kind: 'rejected', invalidatedSignatures: 1 },
      });
      // Un brouillon ne se rejette pas.
      expect(await errorCodeOf(service.reject(ctxOf(ids.head!), versionId, 'Motif'))).toBe(
        'INVALID_STATE',
      );
    });

    it('retrait par l’auteur (withdrawn) puis nouvelle soumission ; refus d’édition de l’auteur', async () => {
      const { versionId } = await submitted('Retrait auteur');
      env.authz.deny('core.document.edit', ids.writer!);
      expect(await errorCodeOf(service.reject(ctxOf(ids.writer!), versionId, 'Modifier'))).toBe(
        'FORBIDDEN',
      );
      env.authz.reset();
      const view = await service.reject(ctxOf(ids.writer!), versionId, 'Modifier le contenu');
      expect(view.steps.map((s) => s.status)).toEqual(['pending', 'pending']);
      expect(env.audit.records.at(-1)!.input.metadata).toMatchObject({ kind: 'withdrawn' });
      const again = await service.submitForReview(ctxOf(ids.writer!), versionId);
      expect(again.status).toBe('in_review');
    });

    it('échec de rendu : approved → draft avec motif ; motif obligatoire ; refusé hors approved', async () => {
      const { versionId } = await approvedVersion('Rendu raté');
      const ctx = ctxOf(ids.service!, 'system');
      expect(await errorCodeOf(env.lifecycle.renderFailed(ctx, versionId, ''))).toBe(
        'REASON_REQUIRED',
      );
      const view = await env.lifecycle.renderFailed(ctx, versionId, 'PDF/A non conforme');
      expect(view.status).toBe('draft');
      expect(view.signatures.every((s) => s.invalidatedAt)).toBe(true);
      expect(await errorCodeOf(env.lifecycle.renderFailed(ctx, versionId, 'Encore'))).toBe(
        'INVALID_STATE',
      );
    });

    it('signée : verrou, version en vigueur ; la nouvelle version signée remplace la précédente (superseded)', async () => {
      const first = await approvedVersion('Remplacement');
      await complete(first.versionId);
      const v1 = await service.getVersion(ctxOf(ids.writer!), first.versionId);
      expect(v1).toMatchObject({ status: 'signed', lockedAt: expect.any(String) });
      const next = await service.newVersion(ctxOf(ids.writer!), first.doc.id, {
        kind: 'major',
        changeReason: 'Refonte fictive',
      });
      expect(next.version).toBe('2.0');
      await service.updateContent(ctxOf(ids.writer!), next.id, {
        tiptapJson: sopContent('Contenu fictif révisé.'),
        revision: 0,
      });
      await service.submitForReview(ctxOf(ids.writer!), next.id);
      await signVersion(env, { signerId: ids.qa!, versionId: next.id, meaning: 'reviewed' });
      await signVersion(env, { signerId: ids.head!, versionId: next.id, meaning: 'approved' });
      await complete(next.id);
      const doc = await service.get(ctxOf(ids.writer!), first.doc.id);
      expect(doc.effectiveVersion?.id).toBe(next.id);
      const old = await env.prisma.documentVersion.findUniqueOrThrow({
        where: { id: first.versionId },
      });
      expect(old).toMatchObject({ status: 'superseded', supersededById: next.id });
      // Comparaison des deux versions (M0-33) : texte modifié.
      const diff = await service.compare(ctxOf(ids.writer!), first.versionId, next.id);
      expect(JSON.stringify(diff)).toContain('révisé');
      // completeSigning hors approved : transition refusée.
      await expect(complete(next.id)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    });

    it('soumission (M6) : compte de service exigé, signature « submitted » sur le hachage', async () => {
      const { versionId } = await approvedVersion('Soumission');
      await complete(versionId);
      const submissionId = '0190b000-0000-7000-8000-00000000500b' as UUID;
      const { signatureId: approvedSig } = await signVersion(env, {
        signerId: ids.head!,
        versionId,
        meaning: 'approved',
        outsidePlan: true,
      });
      expect(
        await errorCodeOf(
          service.markSubmitted(ctxOf(ids.writer!), versionId, submissionId, approvedSig),
        ),
      ).toBe('FORBIDDEN');
      const svc = ctxOf(ids.service!, 'service');
      expect(
        await errorCodeOf(service.markSubmitted(svc, versionId, submissionId, approvedSig)),
      ).toBe('NOT_FOUND');
      const { signatureId: badHash } = await signVersion(env, {
        signerId: ids.head!,
        versionId,
        meaning: 'submitted',
        signedHash: 'a'.repeat(64),
        outsidePlan: true,
      });
      expect(await errorCodeOf(service.markSubmitted(svc, versionId, submissionId, badHash))).toBe(
        'HASH_MISMATCH',
      );
      const { signatureId } = await signVersion(env, {
        signerId: ids.head!,
        versionId,
        meaning: 'submitted',
        outsidePlan: true,
      });
      const view = await service.markSubmitted(svc, versionId, submissionId, signatureId);
      expect(view.status).toBe('submitted');
      expect(env.audit.records.find((r) => r.input.action === 'submit')?.input.after).toEqual({
        submissionId,
        signatureId,
        signerUserId: ids.head,
      });
    });

    it('retrait (obsolete) : motif, signature postérieure au verrou, AQ, permission ; version en vigueur retirée', async () => {
      const { doc, versionId } = await approvedVersion('Retrait');
      await complete(versionId);
      const locked = await env.prisma.documentVersion.findUniqueOrThrow({
        where: { id: versionId },
      });
      const ctx = ctxOf(ids.qa!);
      const sign = (signerId: UUID, signedAt?: Date) =>
        signVersion(env, {
          signerId,
          versionId,
          meaning: 'approved',
          outsidePlan: true,
          ...(signedAt ? { signedAt } : {}),
        });
      const stale = await sign(ids.qa!, new Date(locked.lockedAt!.getTime() - 1000));
      expect(await errorCodeOf(service.retire(ctx, versionId, '', stale.signatureId))).toBe(
        'REASON_REQUIRED',
      );
      expect(await errorCodeOf(service.retire(ctx, versionId, 'Obsolète', stale.signatureId))).toBe(
        'VALIDATION',
      );
      const notQa = await sign(ids.head!, new Date(Date.now() + 1000));
      expect(
        await errorCodeOf(
          service.retire(ctxOf(ids.head!), versionId, 'Obsolète', notQa.signatureId),
        ),
      ).toBe('FORBIDDEN');
      const qaSig = await sign(ids.qa!, new Date(Date.now() + 2000));
      env.authz.deny('core.document.retire', ids.qa!);
      expect(await errorCodeOf(service.retire(ctx, versionId, 'Obsolète', qaSig.signatureId))).toBe(
        'FORBIDDEN',
      );
      env.authz.reset();
      const view = await service.retire(ctx, versionId, 'Procédure abandonnée', qaSig.signatureId);
      expect(view.status).toBe('obsolete');
      expect((await service.get(ctx, doc.id)).effectiveVersion).toBeUndefined();
      // Une version obsolète ne revient pas en arrière (déclencheur d'immuabilité).
      await expect(
        env.prisma.documentVersion.update({ where: { id: versionId }, data: { status: 'signed' } }),
      ).rejects.toThrow(/BIOVIGIL_IMMUTABLE/);
    });

    it('service : délégation (lien, retrait de lien, liste par entité), comparaison refusée, gels non implémentés', async () => {
      const ctx = ctxOf(ids.writer!);
      const a = await createSop('Service A');
      const b = await createSop('Service B');
      const entity = {
        module: 'm0' as const,
        type: 'presentation',
        id: env.fx.presentationId as UUID,
      };
      await service.link(ctx, a.id, entity, 'reference');
      expect((await service.listForEntity(ctx, entity)).map((d) => d.id)).toEqual([a.id]);
      await service.unlink(ctx, a.id, entity, 'Retrait fictif');
      expect(await service.listForEntity(ctx, entity)).toEqual([]);
      expect(
        await errorCodeOf(service.compare(ctx, a.currentVersion.id, b.currentVersion.id)),
      ).toBe('VALIDATION');
      const file = await env.store.put(ctx, {
        bytes: new Uint8Array([1]),
        mime: 'application/pdf',
        filename: 'f.pdf',
      });
      const bin = await service.create(ctx, {
        type: 'report',
        title: 'Binaire',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'upload', fileId: file.fileId },
      });
      expect(
        await errorCodeOf(service.compare(ctx, bin.currentVersion.id, bin.currentVersion.id)),
      ).toBe('VALIDATION');
      await expect(service.setLegalHold()).rejects.toMatchObject({
        code: 'INVALID_STATE',
        details: { lot: 'M0-29' },
      });
      await expect(service.releaseLegalHold()).rejects.toMatchObject({ code: 'INVALID_STATE' });
    });
  },
);
