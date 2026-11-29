/**
 * Suites de contrat d'`ExportService` et d'`ImportService`.
 *
 * @packageDocumentation
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  DocumentService,
  ExportService,
  ImportService,
  RequestContext,
  UUID,
} from '@biovigil/contracts';
import { HEX64, expectBiovigilError, syntheticEntity, type Setup } from './support.js';

/** Configuration de la suite d'export. */
export interface ExportSetup {
  exports: ExportService;
  ctx: RequestContext;
  /**
   * Crée une version de document et rend son identifiant ; `containsPii` : document
   * `restricted_pii`.
   */
  versionId(opts?: { containsPii?: boolean }): Promise<UUID>;
  /** Organisation hors Québec sans autorisation de communication (`DataTransferAuthorization`). */
  unauthorizedOrganizationId: UUID;
  /** Organisation au Québec (aucune autorisation requise). */
  quebecOrganizationId: UUID;
  /** Contexte sans `core.document.export` (facultatif). */
  noExportCtx?: RequestContext;
}

/** Suite de contrat d'`ExportService`. */
export function exportServiceContract(name: string, setup: Setup<ExportSetup>): void {
  describe(`${name} — contrat ExportService`, () => {
    let s: ExportSetup;
    beforeEach(async () => {
      s = await setup();
    });

    it('@REQ-M0-036 renderPdfA : fichier haché, conformité PDF/A', async () => {
      const r = await s.exports.renderPdfA(s.ctx, await s.versionId());
      expect(r.sha256).toMatch(HEX64);
      expect(r.conformance).toMatch(/^PDF\/A/);
    });

    it('renderDocx : fichier haché', async () => {
      const r = await s.exports.renderDocx(s.ctx, await s.versionId(), { language: 'en' });
      expect(r.sha256).toMatch(HEX64);
    });

    it('buildPackage : manifeste avec un élément haché par version', async () => {
      const a = await s.versionId();
      const b = await s.versionId();
      const r = await s.exports.buildPackage(s.ctx, {
        name: 'paquet-synthetique',
        items: [
          { versionId: a, format: 'pdfa' },
          { versionId: b, format: 'docx', pathInZip: 'annexes/b.docx' },
        ],
      });
      expect(r.sha256).toMatch(HEX64);
      expect(r.manifest.items).toHaveLength(2);
      expect(r.manifest.items[1]?.path).toBe('annexes/b.docx');
      for (const item of r.manifest.items) expect(item.sha256).toMatch(HEX64);
      expect(r.manifest.createdBy).toBe(s.ctx.actor.id);
    });

    it('@REQ-M0-058 buildPackage de PII hors Québec sans autorisation : TRANSFER_NOT_AUTHORIZED', async () => {
      const pii = await s.versionId({ containsPii: true });
      await expectBiovigilError(
        s.exports.buildPackage(s.ctx, {
          name: 'paquet-externe',
          items: [{ versionId: pii, format: 'pdfa' }],
          destination: { organizationId: s.unauthorizedOrganizationId },
        }),
        'TRANSFER_NOT_AUTHORIZED',
      );
      const quebec = await s.exports.buildPackage(s.ctx, {
        name: 'paquet-quebec',
        items: [{ versionId: pii, format: 'pdfa' }],
        destination: { organizationId: s.quebecOrganizationId },
      });
      expect(quebec.manifest.items).toHaveLength(1);
      const noPii = await s.exports.buildPackage(s.ctx, {
        name: 'paquet-sans-pii',
        items: [{ versionId: await s.versionId(), format: 'pdfa' }],
        destination: { organizationId: s.unauthorizedOrganizationId },
      });
      expect(noPii.sha256).toMatch(HEX64);
    });

    it('export sans permission : FORBIDDEN', async () => {
      if (!s.noExportCtx) return;
      await expectBiovigilError(
        s.exports.renderPdfA(s.noExportCtx, await s.versionId()),
        'FORBIDDEN',
      );
    });

    it('buildPackage sans élément : VALIDATION', async () => {
      await expectBiovigilError(
        s.exports.buildPackage(s.ctx, { name: 'vide', items: [] }),
        'VALIDATION',
      );
    });
  });
}

/** Configuration de la suite d'import. */
export interface ImportSetup {
  imports: ImportService;
  documents: DocumentService;
  ctx: RequestContext;
  /** Téléverse `n` fichiers synthétiques distincts et rend leurs identifiants. */
  fileIds(n: number): Promise<UUID[]>;
}

/** Suite de contrat d'`ImportService`. */
export function importServiceContract(name: string, setup: Setup<ImportSetup>): void {
  describe(`${name} — contrat ImportService`, () => {
    let s: ImportSetup;
    beforeEach(async () => {
      s = await setup();
    });

    it('@REQ-M0-039 @REQ-M0-050 lot : création numérotée, ajout de fichiers, confirmation, exclusion motivée, clôture', async () => {
      const { batchId, number } = await s.imports.createBatch(s.ctx, {
        sourceDescription: 'Archives synthétiques',
      });
      expect(number).toMatch(/^BIO-/);
      const { itemIds } = await s.imports.addFiles(s.ctx, batchId, await s.fileIds(2));
      expect(itemIds).toHaveLength(2);
      await expectBiovigilError(s.imports.closeBatch(s.ctx, batchId), 'INVALID_STATE');
      const { documentId } = await s.imports.confirmItem(s.ctx, itemIds[0] as UUID, {
        type: 'legacy',
        title: 'Document antérieur synthétique',
        language: 'fr',
        classificationCode: 'LEGACY',
        links: [{ entity: syntheticEntity('m5', 'authorization') }],
        originalStatus: 'signed',
        confidentiality: 'internal',
      });
      expect((await s.documents.get(s.ctx, documentId)).type).toBe('legacy');
      await expectBiovigilError(
        s.imports.excludeItem(s.ctx, itemIds[1] as UUID, ''),
        'REASON_REQUIRED',
      );
      await s.imports.excludeItem(s.ctx, itemIds[1] as UUID, 'Doublon');
      const { transferRecordDocumentId } = await s.imports.closeBatch(s.ctx, batchId);
      expect((await s.documents.get(s.ctx, transferRecordDocumentId)).id).toBe(
        transferRecordDocumentId,
      );
    });

    it('item déjà confirmé : nouvelle confirmation refusée', async () => {
      const { batchId } = await s.imports.createBatch(s.ctx, { sourceDescription: 'Lot B' });
      const { itemIds } = await s.imports.addFiles(s.ctx, batchId, await s.fileIds(1));
      const input = {
        type: 'legacy' as const,
        title: 'Doc',
        language: 'en' as const,
        classificationCode: 'LEGACY',
        links: [],
        originalStatus: 'draft' as const,
        confidentiality: 'internal' as const,
      };
      await s.imports.confirmItem(s.ctx, itemIds[0] as UUID, input);
      await expectBiovigilError(
        s.imports.confirmItem(s.ctx, itemIds[0] as UUID, input),
        'INVALID_STATE',
      );
      await expectBiovigilError(
        s.imports.excludeItem(s.ctx, itemIds[0] as UUID, 'Trop tard'),
        'INVALID_STATE',
      );
    });

    it('fichier inconnu : NOT_FOUND', async () => {
      const { batchId } = await s.imports.createBatch(s.ctx, { sourceDescription: 'Lot C' });
      await expectBiovigilError(
        s.imports.addFiles(s.ctx, batchId, ['0190a000-0000-7000-8000-0000000eeeee' as UUID]),
        'NOT_FOUND',
      );
      await expectBiovigilError(
        s.imports.createBatch(s.ctx, { sourceDescription: ' ' }),
        'REASON_REQUIRED',
      );
    });

    it('lot inconnu : NOT_FOUND', async () => {
      await expectBiovigilError(
        s.imports.addFiles(
          s.ctx,
          '0190a000-0000-7000-8000-0000000fffff' as UUID,
          await s.fileIds(1),
        ),
        'NOT_FOUND',
      );
    });
  });
}
