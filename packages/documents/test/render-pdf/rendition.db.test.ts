/**
 * Rendu final et exports (M0-27) : version approuvée → DOCX + PDF/A-2b (moteur doublé), contrôle
 * de conformité, écriture WORM, renditions, audit, passage à `signed` ; échecs (sortie non
 * conforme, contenu binaire, version non approuvée) ; exports PDF/A et DOCX audités ; file de
 * rendu en processus (essais, visibilité, balayage). Données synthétiques seulement.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UUID } from '@biovigil/contracts';
import { InProcessRenditionQueue } from '../../src/render/pdf/queue.js';
import {
  DEFAULT_WORM_YEARS,
  PdfRenditionService,
  type FinalizeResult,
} from '../../src/render/pdf/rendition.js';
import type { PdfRenderer } from '../../src/render/pdf/renderer.js';
import {
  NODE_CODE,
  conformingPdf,
  createDocEnv,
  ctxOf,
  errorCodeOf,
  hasDatabase,
  signVersion,
  sopContent,
  type DocEnv,
} from '../support/db-env.js';

/** Moteur PDF/A doublé : sortie conforme (ou non) et entrées reçues. */
class FakeRenderer implements PdfRenderer {
  readonly name = 'fake';
  readonly inputs: { fileName: string; size: number }[] = [];
  conforming = true;
  async version() {
    return '1.0-test';
  }
  async convertDocxToPdfA(input: { docx: Uint8Array; fileName: string }) {
    this.inputs.push({ fileName: input.fileName, size: input.docx.length });
    return conformingPdf(this.conforming ? {} : { part: '1' });
  }
}

describe('file de rendu en processus (service doublé)', () => {
  const result = (versionId: UUID) => ({ versionId }) as unknown as FinalizeResult;

  it('rendu réussi : onSuccess, aucun échec compté ; enqueue idempotent pendant un rendu', async () => {
    let calls = 0;
    const done: UUID[] = [];
    const queue = new InProcessRenditionQueue(
      () => ({ finalize: async (id: UUID) => (calls++, result(id)) }) as never,
      { onSuccess: (r) => done.push(r.versionId) },
    );
    queue.enqueue('v1' as UUID);
    queue.enqueue('v1' as UUID);
    await queue.whenIdle();
    expect(calls).toBe(1);
    expect(done).toEqual(['v1']);
    expect(queue.failureCount('v1' as UUID)).toBe(0);
  });

  it('échecs : nouvel essai puis onFailure au dernier essai ; le compte d’échecs est conservé', async () => {
    const failures: unknown[] = [];
    let calls = 0;
    const queue = new InProcessRenditionQueue(
      () =>
        ({
          finalize: async () => {
            calls++;
            throw new Error('moteur indisponible');
          },
        }) as never,
      { attempts: 3, delayMs: 1, onFailure: (_id, e) => failures.push(e) },
    );
    queue.enqueue('v2' as UUID);
    await queue.whenIdle();
    expect(calls).toBe(3);
    expect(failures).toHaveLength(1);
    expect(queue.failureCount('v2' as UUID)).toBe(3);
  });

  it('version pas encore visible comme approuvée : reports bornés puis abandon ; réussite après un échec', async () => {
    let calls = 0;
    const queue = new InProcessRenditionQueue(
      () => ({ finalize: async () => (calls++, null) }) as never,
      { visibilityRetries: 2, delayMs: 1 },
    );
    queue.enqueue('v3' as UUID);
    await queue.whenIdle();
    expect(calls).toBe(3);

    let n = 0;
    const ok: UUID[] = [];
    const flaky = new InProcessRenditionQueue(
      () =>
        ({
          finalize: async (id: UUID) => {
            if (n++ === 0) throw new Error('transitoire');
            return result(id);
          },
        }) as never,
      { delayMs: 1, onSuccess: (r) => ok.push(r.versionId) },
    );
    await flaky.sweep(async () => ['v4' as UUID]);
    expect(ok).toEqual(['v4']);
    expect(flaky.failureCount('v4' as UUID)).toBe(0);
  });
});

describe.skipIf(!hasDatabase)(
  'REQ-M0-031 REQ-M0-047 : rendu final PDF/A et exports (PostgreSQL)',
  () => {
    let env: DocEnv;
    let renditions: PdfRenditionService;
    const renderer = new FakeRenderer();
    const ids: Record<string, UUID> = {};

    beforeAll(async () => {
      env = await createDocEnv('rend');
      renditions = new PdfRenditionService({
        repository: env.repository,
        lifecycle: env.lifecycle,
        store: env.store,
        renderer,
        systemContext: () => ctxOf('0190b000-0000-7000-8000-000000000555' as UUID, 'system'),
      });
      ids.writer = await env.user('pv_specialist');
      ids.qa = await env.user('qa');
      ids.head = await env.user('pv_head');
    });

    afterAll(async () => {
      await env?.close();
    });

    async function approved(title: string, extra: Record<string, unknown> = {}) {
      const doc = await env.repository.create(ctxOf(ids.writer!), {
        type: 'sop',
        title,
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent(`Contenu fictif ${title}.`) },
        ...extra,
      } as never);
      const v = doc.currentVersion.id;
      await env.lifecycle.submitForReview(ctxOf(ids.writer!), v);
      await signVersion(env, { signerId: ids.qa!, versionId: v, meaning: 'reviewed' });
      await signVersion(env, { signerId: ids.head!, versionId: v, meaning: 'approved' });
      return { doc, versionId: v };
    }

    it('fin du verrou WORM : fin de conservation future, sinon plancher de 25 ans', () => {
      const now = new Date();
      const future = new Date(now.getTime() + 40 * 365 * 86_400_000);
      expect(renditions.wormRetainUntil(future)).toEqual(future);
      for (const r of [null, new Date(now.getTime() - 1000)]) {
        const until = renditions.wormRetainUntil(r);
        expect(until.getUTCFullYear() - now.getUTCFullYear()).toBe(DEFAULT_WORM_YEARS);
      }
    });

    it('rendu final : DOCX + PDF/A WORM, renditions et rapport, audit, version signée et verrouillée', async () => {
      const { doc, versionId } = await approved('Rendu');
      const out = await renditions.finalize(versionId);
      expect(out).toMatchObject({
        versionId,
        pdf: { conformance: 'PDF/A-2b', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
        report: { ok: true, veraPdf: 'not_run' },
      });
      expect(renderer.inputs.at(-1)?.fileName).toBe(`${doc.number}_v1.0_fr.docx`);
      const version = await env.repository.getVersion(ctxOf(ids.writer!), versionId);
      expect(version.status).toBe('signed');
      expect(version.lockedAt).toBeDefined();
      expect(version.renditions.map((r) => [r.format, r.conformance ?? null])).toEqual([
        ['pdfa', 'PDF/A-2b'],
        ['docx', null],
      ]);
      const pdfRow = await env.prisma.fileObject.findUniqueOrThrow({
        where: { id: out!.pdf.fileId },
      });
      expect(pdfRow.wormRetainUntil?.toISOString()).toBe(doc.retentionUntil);
      const rendition = await env.prisma.documentRendition.findFirstOrThrow({
        where: { fileId: out!.pdf.fileId },
      });
      expect(rendition).toMatchObject({
        includesSignaturePage: true,
        generatorVersion: expect.stringContaining('fake 1.0-test'),
      });
      expect(
        env.audit.records.filter((r) => r.input.entity.type === 'document_rendition'),
      ).toHaveLength(2);
      // Déjà signée : rien à rendre.
      expect(await renditions.finalize(versionId)).toBeNull();
      // Fichier WORM : la purge est refusée avant la fin du verrou.
      await expect(
        env.prisma.$transaction((tx) =>
          env.store.purge({ ...ctxOf(ids.qa!), tx: tx as never }, out!.pdf.fileId, 'Essai fictif'),
        ),
      ).rejects.toMatchObject({ code: 'RETENTION_HOLD' });
    });

    it('PDF/A non conforme : erreur de rendu, la version reste approved sans rendition', async () => {
      const { versionId } = await approved('Non conforme');
      renderer.conforming = false;
      try {
        await expect(renditions.finalize(versionId)).rejects.toMatchObject({
          name: 'PdfRenderError',
          code: 'bad_output',
        });
      } finally {
        renderer.conforming = true;
      }
      const version = await env.repository.getVersion(ctxOf(ids.writer!), versionId);
      expect(version).toMatchObject({ status: 'approved', renditions: [] });
      // La file en processus termine le rendu au nouvel essai.
      const ok: UUID[] = [];
      const queue = new InProcessRenditionQueue(() => renditions, {
        onSuccess: (r) => ok.push(r.versionId),
      });
      await queue.sweep(async () => [versionId]);
      expect(ok).toEqual([versionId]);
    });

    it('version non approuvée : null ; document restreint : fichiers chiffrés', async () => {
      const draft = await env.repository.create(ctxOf(ids.writer!), {
        type: 'report',
        title: 'Brouillon',
        module: 'm0',
        language: 'en',
        classificationCode: NODE_CODE,
        source: { kind: 'blank' },
      });
      expect(await renditions.finalize(draft.currentVersion.id)).toBeNull();
      const { versionId } = await approved('Restreint', { confidentiality: 'restricted_pii' });
      const out = await renditions.finalize(versionId);
      const row = await env.prisma.fileObject.findUniqueOrThrow({
        where: { id: out!.docx.fileId },
      });
      expect(row.encryptionKeyId).not.toBeNull();
    });

    it('exports : PDF/A d’une version signée (rendu WORM existant), DOCX audité, refus et erreurs', async () => {
      const { versionId } = await approved('Export');
      const ctx = ctxOf(ids.writer!);
      expect(await errorCodeOf(renditions.exportPdfA(ctx, versionId))).toBe('INVALID_STATE');
      const draftDocx = await renditions.exportDocx(ctx, versionId, { language: 'en' });
      expect(draftDocx.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(env.events.published.at(-1)).toMatchObject({
        name: 'core.export.generated',
        payload: { kind: 'docx', exportId: draftDocx.fileId },
      });
      const done = await renditions.finalize(versionId);
      const pdf = await renditions.exportPdfA(ctx, versionId);
      expect(pdf).toEqual({
        fileId: done!.pdf.fileId,
        sha256: done!.pdf.sha256,
        conformance: 'PDF/A-2b',
      });
      const exportAudit = env.audit.records.at(-1)!.input;
      expect(exportAudit).toMatchObject({ action: 'export', after: { format: 'pdfa' } });
      const permission = env.authz.calls
        .filter((c) => c.permission === 'core.document.export')
        .at(-1);
      expect(permission?.resource?.attributes).toMatchObject({
        format: 'pdfa',
        versionSigned: true,
      });
      env.authz.deny('core.document.export', ids.writer!);
      expect(await errorCodeOf(renditions.exportDocx(ctx, versionId))).toBe('FORBIDDEN');
      env.authz.reset();
    });

    it('contenu binaire : rendu final refusé (INVALID_STATE), export DOCX refusé (VALIDATION)', async () => {
      const ctx = ctxOf(ids.writer!);
      const file = await env.store.put(ctx, {
        bytes: new TextEncoder().encode('%PDF-1.7 fictif'),
        mime: 'application/pdf',
        filename: 'fictif.pdf',
      });
      const doc = await env.repository.create(ctx, {
        type: 'sop',
        title: 'Binaire',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'upload', fileId: file.fileId },
      });
      const v = doc.currentVersion.id;
      expect(await errorCodeOf(renditions.exportDocx(ctx, v))).toBe('VALIDATION');
      await env.lifecycle.submitForReview(ctx, v);
      await signVersion(env, { signerId: ids.qa!, versionId: v, meaning: 'reviewed' });
      await signVersion(env, { signerId: ids.head!, versionId: v, meaning: 'approved' });
      await expect(renditions.finalize(v)).rejects.toMatchObject({
        code: 'INVALID_STATE',
        details: { reason: 'binary_not_supported' },
      });
    });
  },
);
