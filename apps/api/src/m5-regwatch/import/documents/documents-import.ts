/**
 * Import des documents antérieurs (lot M5-29d ; §5.4) : pièces de la trousse (`01-…05-*` : PDF,
 * PNG, PPTX) et `agent2_etapes.md`, déposées telles quelles dans le dépôt documentaire de M0
 * (fichier WORM + document `origin = imported`, mention « maquette »), rattachées au module. Aucune
 * donnée structurée n'en est extraite. Les fichiers **ne sont pas dans le dépôt**.
 *
 * Le procès-verbal de transfert signé par l'AQ relève du lot d'import de M0 (`ImportBatch`, P4) :
 * `ImportService` n'est pas exposé à M5 (anomalie `import_batch_unavailable` consignée).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext } from '@biovigil/contracts';
import { m5Ref, type M5Platform } from '../../common/platform.js';

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  md: 'text/markdown',
};

/** Dépose une pièce antérieure (dans la transaction de l'import). */
export async function depositLegacyDocument(
  p: M5Platform,
  ctx: RequestContext,
  tctx: TxRequestContext,
  input: { path: string; bytes: Uint8Array; importId: string },
): Promise<{ documentId: string; sha256: string }> {
  const ext = input.path.split('.').pop()?.toLowerCase() ?? 'bin';
  const filename = input.path.split('/').pop() ?? input.path;
  const stored = await p.storage.put(ctx, {
    bytes: input.bytes,
    mime: MIME[ext] ?? 'application/octet-stream',
    filename,
  });
  const doc = await p.documents.create(tctx, {
    type: 'legacy',
    title: `Document antérieur (maquette) — ${filename}`,
    module: 'm5',
    language: 'fr',
    confidentiality: 'confidential',
    classificationCode: 'RA-M5-LEGACY',
    links: [{ entity: m5Ref('legacy_import', input.importId) }],
    source: { kind: 'upload', fileId: stored.fileId },
  });
  return { documentId: doc.id, sha256: stored.sha256 };
}
