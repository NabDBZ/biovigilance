/**
 * Chaîne documentaire de bout en bout par l'API (supertest) : créer → réviser → soumettre en
 * revue → signer « reviewed » puis « approved » (signatures simulées, M0-25 en parallèle) →
 * rendu PDF/A-2b réel par LibreOffice local avec page de signatures → rendus WORM → `signed`.
 * Échec de rendu : la version reste `approved`. Données synthétiques ; veraPDF non installé.
 */
import { execFile, execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  documentViewSchema,
  storedFileSchema,
  versionViewSchema,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { DocumentLifecycle } from '@biovigil/documents/lifecycle';
import {
  LibreOfficePdfRenderer,
  PdfRenderError,
  checkPdfAConformance,
  type InProcessRenditionQueue,
  type PdfConversionInput,
  type PdfRenderer,
} from '@biovigil/documents/render/pdf';
import { simulateSignature } from './support/esign.js';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from './support/documents.js';

const run = promisify(execFile);
const hasSoffice = (() => {
  try {
    execFileSync('soffice', ['--version'], { stdio: 'ignore', timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
})();
if (hasDatabase && !hasSoffice && process.env.CI) {
  throw new Error('LibreOffice (soffice) est requis en CI pour le rendu PDF/A.');
}

/** Moteur réel, avec une panne simulable (essais de l'échec de rendu). */
class ToggleRenderer implements PdfRenderer {
  readonly name = 'libreoffice';
  failing = false;
  calls = 0;
  private readonly inner = new LibreOfficePdfRenderer();
  version() {
    return this.inner.version();
  }
  async convertDocxToPdfA(input: PdfConversionInput) {
    this.calls++;
    if (this.failing) throw new PdfRenderError('engine_failed', 'panne simulée');
    return this.inner.convertDocxToPdfA(input);
  }
}

async function pdfText(pdf: Buffer): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'biovigil-e2e-'));
  try {
    await writeFile(path.join(dir, 'a.pdf'), pdf);
    return (await run('pdftotext', ['-layout', path.join(dir, 'a.pdf'), '-'])).stdout;
  } catch {
    return '';
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe.skipIf(!hasDatabase || !hasSoffice)(
  'M0-23/24/27 de bout en bout : créer → réviser → approuver → PDF/A WORM',
  () => {
    let env: PlatformTestEnv;
    let lifecycle: DocumentLifecycle;
    let queue: InProcessRenditionQueue;
    const renderer = new ToggleRenderer();
    const failures: UUID[] = [];
    const ids: Record<string, UUID> = {};
    const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];
    const api = (method: 'get' | 'post' | 'put', url: string, who: UUID) =>
      request(server())[method](`/api/v1/m0${url}`).set(env.as(who));
    const download = async (fileId: string, who: UUID): Promise<Buffer> => {
      const url = await api('get', `/files/${fileId}/download-url`, who);
      expect(url.status).toBe(200);
      const signed = new URL(url.body.url as string);
      const res = await request(server())
        .get(`${signed.pathname}${signed.search}`)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(res.status).toBe(200);
      return res.body as Buffer;
    };

    beforeAll(async () => {
      env = await createPlatformTestEnv('doce2e', {
        app: {
          documents: {
            renderer,
            renditionQueue: { delayMs: 20, onFailure: (id) => failures.push(id) },
          },
        },
      });
      await seedDocumentFixtures(env.db.prisma);
      ids.writer = await env.user('pv_specialist', 'Rédactrice fictive');
      ids.qa = await env.user('qa', 'Réviseur AQ fictif');
      ids.head = await env.user('pv_head', 'Responsable PV fictive');
      ids.auditor = await env.user('read_only_auditor');
      lifecycle = env.app.get<DocumentLifecycle>('biovigil:api:DocumentLifecycle');
      queue = env.app.get<InProcessRenditionQueue>('biovigil:api:RenditionQueue');
    }, 180_000);

    afterAll(async () => {
      await env?.close();
    });

    it('REQ-M0-027 REQ-M0-028 REQ-M0-031 REQ-M0-033 REQ-M0-047 : chaîne complète jusqu’au PDF/A-2b signé, avec page de signatures', async () => {
      // Créer.
      const created = await api('post', '/documents', ids.writer!).send({
        type: 'sop',
        title: 'SOP fictive de gestion des cas',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent('Première rédaction fictive.') },
      });
      expect(created.status).toBe(201);
      const doc = documentViewSchema.parse(created.body);
      ids.doc = doc.id;
      ids.v1 = doc.currentVersion.id;
      // Réviser (brouillon) puis soumettre en revue.
      const edit = await api('put', `/document-versions/${ids.v1}/content`, ids.writer!).send({
        tiptapJson: sopContent('Procédure synthétique révisée de gestion des cas.'),
        revision: 0,
      });
      expect(edit.status).toBe(200);
      const review = await api(
        'post',
        `/document-versions/${ids.v1}/submit-for-review`,
        ids.writer!,
      );
      expect(review.status).toBe(200);
      const inReview = versionViewSchema.parse(review.body);
      expect(inReview.status).toBe('in_review');
      // Signatures simulées : réviseur AQ puis approbatrice.
      await simulateSignature(env, lifecycle, {
        signerId: ids.qa!,
        versionId: ids.v1!,
        meaning: 'reviewed',
        printedName: 'Réviseur AQ fictif',
        title: 'Assurance qualité',
      });
      const approved = await simulateSignature(env, lifecycle, {
        signerId: ids.head!,
        versionId: ids.v1!,
        meaning: 'approved',
        printedName: 'Responsable PV fictive',
        title: 'Responsable de la pharmacovigilance',
      });
      expect(approved.view?.status).toBe('approved');
      // Rendu PDF/A + WORM par la file (après la validation de la transaction de signature).
      await queue.whenIdle();
      const signed = documentViewSchema.parse(
        (await api('get', `/documents/${ids.doc}`, ids.writer!)).body,
      );
      expect(signed.currentVersion.status).toBe('signed');
      expect(signed.currentVersion.lockedAt).toBeDefined();
      expect(signed.effectiveVersion?.id).toBe(ids.v1);
      expect(signed.currentVersion.signatures.map((s) => s.meaning)).toEqual([
        'reviewed',
        'approved',
      ]);
      const pdfa = signed.currentVersion.renditions.find((r) => r.format === 'pdfa');
      const docx = signed.currentVersion.renditions.find((r) => r.format === 'docx');
      expect(pdfa).toMatchObject({ conformance: 'PDF/A-2b', language: 'fr' });
      expect(docx).toBeDefined();

      // Rendu : rapport de conformité, page de signatures, version du générateur.
      const rendition = await env.db.prisma.documentRendition.findFirstOrThrow({
        where: { documentVersionId: ids.v1!, format: 'pdfa' },
        include: { file: true },
      });
      expect(rendition.includesSignaturePage).toBe(true);
      expect(rendition.generatorVersion).toMatch(/biovigil-docx.*libreoffice LibreOffice/);
      expect(rendition.conformanceReport).toMatchObject({
        ok: true,
        profile: 'PDF/A-2b',
        veraPdf: 'not_run',
        checks: { pdfaPart: '2', pdfaConformance: 'B', notEncrypted: true, fontsEmbedded: true },
      });
      // WORM jusqu'à la fin de la conservation (25 ans, REQ-M0-042).
      const document = await env.db.prisma.document.findUniqueOrThrow({ where: { id: ids.doc! } });
      expect(rendition.file.wormRetainUntil?.toISOString()).toBe(
        document.retentionUntil?.toISOString(),
      );
      expect(rendition.file.mime).toBe('application/pdf');
      await expect(
        env.db.prisma.$transaction((tx) =>
          env.platform.store.purge(
            {
              actor: {
                kind: 'system',
                id: '00000000-0000-7000-8000-000000000001' as UUID,
                roles: [],
                permissions: new Set(),
              },
              locale: 'fr',
              correlationId: 'corr-purge',
              tx: tx as unknown as TxClient,
            },
            rendition.fileId as UUID,
            'Essai de destruction prématurée (synthétique)',
          ),
        ),
      ).rejects.toMatchObject({ code: 'RETENTION_HOLD' });
      await expect(
        env.db.prisma.$executeRawUnsafe(
          `UPDATE document_renditions SET conformance = 'x' WHERE id = $1::uuid`,
          rendition.id,
        ),
      ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);

      // Audit et événements de la chaîne.
      const statusEvents = await env.db.prisma.eventOutbox.findMany({
        where: { name: 'core.document_version.status_changed' },
        orderBy: { occurredAt: 'asc' },
      });
      expect(statusEvents.map((e) => (e.payload as { to: string }).to)).toEqual([
        'in_review',
        'approved',
        'signed',
      ]);
      const renditionAudit = await env.db.prisma.auditEvent.findMany({
        where: { entityType: 'document_rendition', action: 'create' },
      });
      expect(renditionAudit).toHaveLength(2);
      const chain = await request(server())
        .post('/api/v1/m0/audit-chain/verify')
        .set(env.as(ids.qa!))
        .send({});
      expect(chain.body).toMatchObject({ ok: true });

      // Export PDF/A par l'inspecteur (version signée) : fichier WORM, audité, publié.
      const exported = await api('post', `/document-versions/${ids.v1}/exports`, ids.auditor!).send(
        {
          format: 'pdfa',
        },
      );
      expect(exported.status).toBe(200);
      const file = storedFileSchema.parse(exported.body);
      expect(file).toEqual({ fileId: pdfa?.fileId, sha256: pdfa?.sha256 });
      const bytes = await download(file.fileId, ids.auditor!);
      const report = await checkPdfAConformance(new Uint8Array(bytes));
      expect(report.ok).toBe(true);
      expect(report.pageCount).toBeGreaterThanOrEqual(2);
      const text = (await pdfText(bytes)).replace(/\s+/g, ' ');
      if (text) {
        expect(text).toContain('Page de signatures');
        expect(text).toContain('Réviseur AQ fictif');
        expect(text).toContain('Responsable PV');
        expect(text).toContain('Approuvé');
        expect(text).toContain('HE (UTC−05:00)');
        expect(text.replace(/ /g, '')).toContain(signed.currentVersion.hashSha256);
      }
      expect(
        await env.db.prisma.eventOutbox.count({ where: { name: 'core.export.generated' } }),
      ).toBe(1);
      const docxExport = await api(
        'post',
        `/document-versions/${ids.v1}/exports`,
        ids.auditor!,
      ).send({
        format: 'docx',
      });
      expect(docxExport.status).toBe(403);
    }, 180_000);

    it('REQ-M0-033 REQ-M0-047 : échec de rendu — la version reste « approved » ; reprise ; la 1.0 passe à « superseded »', async () => {
      const v2 = versionViewSchema.parse(
        (
          await api('post', `/documents/${ids.doc}/versions`, ids.writer!).send({
            kind: 'minor',
            changeReason: 'Précision du paragraphe 2 (synthétique)',
          })
        ).body,
      );
      expect(v2.version).toBe('1.1');
      expect(
        (await api('post', `/document-versions/${v2.id}/submit-for-review`, ids.writer!)).status,
      ).toBe(200);
      renderer.failing = true;
      const before = renderer.calls;
      await simulateSignature(env, lifecycle, {
        signerId: ids.qa!,
        versionId: v2.id,
        meaning: 'reviewed',
        printedName: 'Réviseur AQ fictif',
      });
      await simulateSignature(env, lifecycle, {
        signerId: ids.head!,
        versionId: v2.id,
        meaning: 'approved',
        printedName: 'Responsable PV fictive',
      });
      await queue.whenIdle();
      expect(renderer.calls - before).toBe(2);
      expect(failures).toEqual([v2.id]);
      const stuck = await env.db.prisma.documentVersion.findUniqueOrThrow({ where: { id: v2.id } });
      expect(stuck.status).toBe('approved');
      expect(
        await env.db.prisma.documentRendition.count({ where: { documentVersionId: v2.id } }),
      ).toBe(0);
      const pdfaOfApproved = await api(
        'post',
        `/document-versions/${v2.id}/exports`,
        ids.writer!,
      ).send({
        format: 'pdfa',
      });
      expect(pdfaOfApproved.status).toBe(409);

      renderer.failing = false;
      queue.enqueue(v2.id);
      await queue.whenIdle();
      const doc = documentViewSchema.parse(
        (await api('get', `/documents/${ids.doc}`, ids.writer!)).body,
      );
      expect(doc.effectiveVersion?.version).toBe('1.1');
      const v1 = await env.db.prisma.documentVersion.findUniqueOrThrow({ where: { id: ids.v1! } });
      expect(v1).toMatchObject({ status: 'superseded', supersededById: v2.id });
      // DOCX à la demande d'une version signée : sans filigrane, audité.
      const docx = await api('post', `/document-versions/${v2.id}/exports`, ids.writer!).send({
        format: 'docx',
        language: 'en',
      });
      expect(docx.status).toBe(200);
      storedFileSchema.parse(docx.body);
    }, 180_000);
  },
);
