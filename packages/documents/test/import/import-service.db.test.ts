/**
 * Service d'import de la documentation antérieure (M0-36 à M0-39 ; REQ-M0-036, 038, 039, 050,
 * 060) sur une base PostgreSQL jetable : lots, ingestion (texte, ZIP, EML, OCR, antivirus,
 * doublons, MSG non pris en charge), PII suspectées, confirmation en document importé, exclusion
 * motivée, clôture avec procès-verbal de transfert. Données synthétiques seulement.
 */
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UUID } from '@biovigil/contracts';
import { FixedOcrEngine, PrismaImportService } from '../../src/import/index.js';
import {
  NODE_CODE,
  createDocEnv,
  ctxOf,
  errorCodeOf,
  hasDatabase,
  type DocEnv,
} from '../support/db-env.js';

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const bytes = (s: string) => new TextEncoder().encode(s);

function eml(): Uint8Array {
  return bytes(
    [
      'From: "Expéditeur fictif" <expediteur@exemple.test>',
      'Subject: Rapport synthétique',
      'Date: Tue, 10 Jan 2017 10:00:00 -0500',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="XYZ"',
      '',
      '--XYZ',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Bonjour, voici la procédure de rappel fictive.',
      '--XYZ',
      'Content-Type: application/octet-stream; name="annexe.txt"',
      'Content-Disposition: attachment; filename="annexe.txt"',
      '',
      'Annexe fictive de la procédure.',
      '--XYZ--',
      '',
    ].join('\r\n'),
  );
}

describe.skipIf(!hasDatabase)(
  'REQ-M0-036 REQ-M0-038 REQ-M0-039 REQ-M0-060 : import (PostgreSQL)',
  () => {
    let env: DocEnv;
    let imports: PrismaImportService;
    const ids: Record<string, UUID> = {};
    const files: Record<string, UUID> = {};
    const names: Record<string, string> = {};

    beforeAll(async () => {
      env = await createDocEnv('imp');
      imports = new PrismaImportService({
        db: env.prisma,
        audit: env.audit,
        events: env.events,
        authz: env.authz,
        store: env.store,
        repository: env.repository,
        ocr: new FixedOcrEngine(
          {},
          { text: 'Procédure numérisée fictive de la qualité.', confidence: 0.91 },
        ),
      });
      ids.operator = await env.user('regulatory_affairs');
      ids.qa = await env.user('qa');
      const ctx = ctxOf(ids.operator);
      const put = async (key: string, filename: string, data: Uint8Array, mime: string) => {
        const f = await env.store.put(ctx, { bytes: data, mime, filename });
        files[key] = f.fileId;
        names[f.fileId] = filename;
      };
      const zip = new JSZip();
      zip.file('dossier/lisez.txt', 'Texte fictif dans une archive pour la procédure.');
      zip.file('dossier/scan.pdf', '%PDF-1.4 numérisé sans couche texte');
      await put(
        'text',
        'procedure.txt',
        bytes(
          'La procédure fictive du produit et des lots est décrite dans le dossier : Bio-Produit fictif ER, DIN 99000001.',
        ),
        'text/plain',
      );
      await put(
        'zip',
        'archive.zip',
        await zip.generateAsync({ type: 'uint8array' }),
        'application/zip',
      );
      await put('eml', 'courriel.eml', eml(), 'application/octet-stream');
      await put('virus', 'virus.txt', bytes(EICAR), 'text/plain');
      await put('msg', 'message.msg', bytes('pas un MSG'), 'application/vnd.ms-outlook');
      await put('pii', 'dossier.txt', bytes('Patient synthétique né le 1980-01-01.'), 'text/plain');
      await put('badzip', 'casse.zip', bytes('pas une archive'), 'application/zip');
    });

    afterAll(async () => {
      await env?.close();
    });

    it('lot : numéro BIO-IMP, audit ; permission exigée', async () => {
      const ctx = ctxOf(ids.operator!);
      const batch = await imports.createBatch(ctx, { sourceDescription: 'Archives fictives 2017' });
      ids.batch = batch.batchId;
      expect(batch.number).toMatch(/^BIO-IMP-\d{4}-\d+$/);
      expect(env.audit.records.at(-1)!.input).toMatchObject({
        action: 'create',
        entity: { type: 'import_batch', id: batch.batchId },
      });
      env.authz.deny('core.import.run', ids.operator!);
      expect(await errorCodeOf(imports.createBatch(ctx, { sourceDescription: 'x' }))).toBe(
        'FORBIDDEN',
      );
      env.authz.reset();
    });

    it('ingestion : texte et suggestions, ZIP décompressé en items enfants, OCR, EML, antivirus, MSG, PII', async () => {
      const ctx = ctxOf(ids.operator!);
      const { itemIds } = await imports.addFiles(ctx, ids.batch!, Object.values(files), names);
      const batch = await imports.getBatch(ctx, ids.batch!);
      expect(batch.status).toBe('review');
      expect(batch.items).toHaveLength(itemIds.length);
      const byName = (n: string) => batch.items.find((i) => i.originalFilename === n)!;

      const text = byName('procedure.txt');
      expect(text).toMatchObject({
        status: 'needs_review',
        detectedLanguage: 'fr',
        piiSuspected: false,
      });
      expect((text.suggestions as { kind: string }[]).map((s) => s.kind)).toEqual(
        expect.arrayContaining(['din', 'product']),
      );

      const archive = byName('archive.zip');
      expect(archive).toMatchObject({
        status: 'excluded',
        errors: { container: 'archive_extracted' },
      });
      const inner = byName('lisez.txt');
      expect(inner).toMatchObject({ parentItemId: archive.id, originalPath: 'dossier/lisez.txt' });
      const scan = byName('scan.pdf');
      expect(scan).toMatchObject({ ocrApplied: true, ocrConfidence: 0.91, status: 'needs_review' });

      const mail = byName('courriel.eml');
      expect(mail).toMatchObject({ mime: 'message/rfc822', status: 'needs_review' });
      expect(byName('annexe.txt')).toMatchObject({ parentItemId: mail.id, mime: 'text/plain' });

      expect(byName('virus.txt')).toMatchObject({ status: 'failed', textFileId: null });
      expect((byName('virus.txt').errors as { virus: string }).virus).toBeTruthy();
      expect(byName('message.msg')).toMatchObject({
        status: 'failed',
        errors: { email: 'errors.import.msg_unsupported' },
      });
      expect(byName('casse.zip').status).toBe('failed');
      expect(byName('dossier.txt')).toMatchObject({
        piiSuspected: true,
        errors: { pii: ['birth_date', 'patient_mention'] },
      });
      expect(batch.counts).toMatchObject({ needs_review: expect.any(Number), failed: 3 });
      expect(env.audit.records.filter((r) => r.input.action === 'import')).toHaveLength(
        itemIds.length,
      );
      expect((await imports.listBatches(ctx)).map((b) => b.id)).toContain(ids.batch);
    });

    it('doublon : même empreinte dans un autre lot → duplicate lié à l’item d’origine ; erreurs de lot et de fichier', async () => {
      const ctx = ctxOf(ids.operator!);
      const other = await imports.createBatch(ctx, { sourceDescription: 'Second lot fictif' });
      const { itemIds } = await imports.addFiles(ctx, other.batchId, [files.text!]);
      const item = await imports.getItem(ctx, itemIds[0]!);
      const original = (await imports.getBatch(ctx, ids.batch!)).items.find(
        (i) => i.originalFilename === 'procedure.txt',
      );
      // Sans nom d'origine : nom dérivé de l'identifiant du fichier.
      expect(item).toMatchObject({
        status: 'duplicate',
        duplicateOfItemId: original!.id,
        originalFilename: `${files.text}.bin`,
      });
      expect(
        await errorCodeOf(
          imports.addFiles(ctx, '0190b000-0000-7000-8000-00000000dead' as UUID, [files.text!]),
        ),
      ).toBe('NOT_FOUND');
      expect(
        await errorCodeOf(
          imports.addFiles(ctx, other.batchId, ['0190b000-0000-7000-8000-00000000dead' as UUID]),
        ),
      ).toBe('NOT_FOUND');
      expect(
        await errorCodeOf(imports.getItem(ctx, '0190b000-0000-7000-8000-00000000dead' as UUID)),
      ).toBe('NOT_FOUND');
      expect(
        await errorCodeOf(imports.getBatch(ctx, '0190b000-0000-7000-8000-00000000dead' as UUID)),
      ).toBe('NOT_FOUND');
    });

    it('REQ-M0-060 : confirmation — document importé, texte indexé après confirmation ; PII → restricted_pii exigé', async () => {
      const ctx = ctxOf(ids.qa!);
      const batch = await imports.getBatch(ctx, ids.batch!);
      const text = batch.items.find((i) => i.originalFilename === 'procedure.txt')!;
      const pii = batch.items.find((i) => i.originalFilename === 'dossier.txt')!;
      const input = {
        type: 'legacy' as const,
        title: 'Procédure fictive importée',
        language: 'fr' as const,
        classificationCode: NODE_CODE,
        links: [
          { entity: { module: 'm0' as const, type: 'product', id: env.fx.productId as UUID } },
        ],
        originalStatus: 'signed' as const,
        confidentiality: 'internal' as const,
      };
      expect(await errorCodeOf(imports.confirmItem(ctx, pii.id as UUID, input))).toBe('VALIDATION');
      const { documentId } = await imports.confirmItem(ctx, text.id as UUID, input);
      const doc = await env.prisma.document.findUniqueOrThrow({ where: { id: documentId } });
      expect(doc.origin).toBe('imported');
      const entry = await env.prisma.searchEntry.findFirstOrThrow({
        where: { sourceId: documentId },
      });
      expect(entry.body).toContain('DIN 99000001');
      expect(env.events.published.at(-1)).toMatchObject({
        name: 'core.import.item_confirmed',
        payload: { itemId: text.id, documentId },
      });
      expect(await errorCodeOf(imports.confirmItem(ctx, text.id as UUID, input))).toBe(
        'INVALID_STATE',
      );
      // Restreint : document créé, mais aucun texte indexé.
      const restricted = await imports.confirmItem(ctx, pii.id as UUID, {
        ...input,
        title: 'Dossier restreint importé',
        confidentiality: 'restricted_pii',
      });
      const piiEntry = await env.prisma.searchEntry.findFirstOrThrow({
        where: { sourceId: restricted.documentId },
      });
      expect(piiEntry.body).toBe('');
    });

    it('exclusion motivée ; clôture refusée tant qu’un item est ouvert, puis procès-verbal de transfert', async () => {
      const ctx = ctxOf(ids.operator!);
      const batch = await imports.getBatch(ctx, ids.batch!);
      const confirmed = batch.items.find((i) => i.status === 'confirmed')!;
      expect(await errorCodeOf(imports.excludeItem(ctx, confirmed.id as UUID, 'Motif'))).toBe(
        'INVALID_STATE',
      );
      expect(await errorCodeOf(imports.excludeItem(ctx, confirmed.id as UUID, ' '))).toBe(
        'REASON_REQUIRED',
      );
      await expect(imports.closeBatch(ctx, ids.batch!)).rejects.toMatchObject({
        code: 'VALIDATION',
        i18nKey: 'errors.import.items_pending',
      });
      for (const i of batch.items.filter((x) => !['confirmed', 'excluded'].includes(x.status))) {
        await imports.excludeItem(ctx, i.id as UUID, 'Hors périmètre fictif');
      }
      const excluded = await imports.getItem(
        ctx,
        batch.items.find((i) => i.status === 'failed')!.id as UUID,
      );
      expect(excluded.errors).toMatchObject({ excludedReason: 'Hors périmètre fictif' });
      const { transferRecordDocumentId } = await imports.closeBatch(ctx, ids.batch!);
      const record = await env.repository.get(ctx, transferRecordDocumentId);
      expect(record).toMatchObject({ type: 'validation_record' });
      expect(record.currentVersion.steps.map((s) => [s.meaning, s.assignee])).toEqual([
        ['authored', ids.operator],
        ['reviewed', 'qa'],
      ]);
      const content = await env.repository.getContent(ctx, record.currentVersion.id);
      const json = JSON.stringify(content.tiptapJson);
      expect(json).toContain(confirmed.sha256);
      expect(json).toContain('Hors périmètre fictif');
      expect(json).toContain('archive_extracted');
      const closed = await imports.getBatch(ctx, ids.batch!);
      expect(closed).toMatchObject({ status: 'completed', transferRecordDocumentId });
      expect(env.events.published.at(-1)).toMatchObject({ name: 'core.import.batch_completed' });
      expect(await errorCodeOf(imports.closeBatch(ctx, ids.batch!))).toBe('INVALID_STATE');
      expect(await errorCodeOf(imports.addFiles(ctx, ids.batch!, [files.text!]))).toBe(
        'INVALID_STATE',
      );
    });
  },
);
