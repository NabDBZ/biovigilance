/**
 * Gestionnaires MSW de l'import antérieur (lots M0-36 à M0-39, écran E11) pour l'API simulée :
 * lots et items en mémoire, empreintes du stockage simulé, doublons, PII suspectées par nom de
 * fichier, confirmation, exclusion et clôture. Données synthétiques.
 */
import { BiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { guardedResponse, type InMemoryBusiness } from '@biovigil/testing';
import { http, HttpResponse, type HttpHandler } from 'msw';

const API = '/api/v1/m0';

interface Item {
  id: UUID;
  batchId: UUID;
  originalFilename: string;
  fileId: UUID;
  sha256: string;
  mime: string;
  status: string;
  ocrApplied: boolean;
  piiSuspected: boolean;
  duplicateOfItemId?: UUID;
  confirmedDocumentId?: UUID;
}

/** Construit les gestionnaires ; à placer avant ceux de plateforme. */
export function createImportHandlers(
  biz: InMemoryBusiness,
  contextOf: (r: Request) => RequestContext,
): HttpHandler[] {
  const batches = new Map<UUID, Record<string, unknown> & { id: UUID; items: Item[] }>();
  let seq = 0;
  const view = (b: Record<string, unknown> & { items: Item[] }) => {
    const counts: Record<string, number> = {};
    for (const i of b.items) counts[i.status] = (counts[i.status] ?? 0) + 1;
    return { ...b, counts };
  };
  const find = (itemId: string) => {
    for (const b of batches.values()) {
      const i = b.items.find((x) => x.id === itemId);
      if (i) return i;
    }
    throw new BiovigilError('NOT_FOUND', 'errors.import.item_not_found');
  };
  return [
    // Indicateurs de l'AQ (valeurs synthétiques : vérification de la nuit, test il y a 12 jours).
    http.get(`*${API}/qa-indicators`, ({ request }) =>
      guardedResponse(request, async () => {
        if (!contextOf(request).actor.permissions.has('core.audit.read'))
          throw new BiovigilError('FORBIDDEN', 'errors.forbidden', {
            permission: 'core.audit.read',
          });
        const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
        return HttpResponse.json({
          lastChainVerification: { at: ago(8 * 3_600_000), ok: true },
          lastRestoreTest: { at: ago(12 * 86_400_000), ok: true },
          pendingImportItems: [...batches.values()]
            .flatMap((b) => b.items)
            .filter((i) => i.status === 'needs_review').length,
        });
      }),
    ),
    http.get(`*${API}/imports`, ({ request }) =>
      guardedResponse(request, async () =>
        HttpResponse.json(
          [...batches.values()].map(({ items: _i, ...b }) => ({
            ...b,
            counts: view({ ...b, items: _i }).counts,
          })),
        ),
      ),
    ),
    http.post(`*${API}/imports`, ({ request }) =>
      guardedResponse(request, async () => {
        const body = (await request.json()) as { sourceDescription: string };
        seq += 1;
        const b = {
          id: globalThis.crypto.randomUUID() as UUID,
          number: `BIO-IMP-2026-${String(seq).padStart(6, '0')}`,
          sourceDescription: body.sourceDescription,
          status: 'draft',
          createdAt: new Date().toISOString(),
          items: [] as Item[],
        };
        batches.set(b.id, b);
        return HttpResponse.json({ batchId: b.id, number: b.number }, { status: 201 });
      }),
    ),
    http.get(`*${API}/imports/:id`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const b = batches.get(params.id as UUID);
        if (!b) throw new BiovigilError('NOT_FOUND', 'errors.import.batch_not_found');
        return HttpResponse.json(view(b));
      }),
    ),
    http.post(`*${API}/imports/:id/files`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const b = batches.get(params.id as UUID);
        if (!b) throw new BiovigilError('NOT_FOUND', 'errors.import.batch_not_found');
        const body = (await request.json()) as {
          fileIds: UUID[];
          filenames?: Record<string, string>;
        };
        const ids: UUID[] = [];
        for (const fileId of body.fileIds) {
          const head = biz.core.storage.head(fileId);
          const sha256 = head?.sha256 ?? '0'.repeat(64);
          const name = body.filenames?.[fileId] ?? fileId;
          const dup = [...batches.values()]
            .flatMap((x) => (x.id === b.id ? [] : x.items))
            .find((i) => i.sha256 === sha256);
          const item: Item = {
            id: globalThis.crypto.randomUUID() as UUID,
            batchId: b.id,
            originalFilename: name,
            fileId,
            sha256,
            mime: head?.mime ?? 'application/octet-stream',
            status: dup ? 'duplicate' : 'needs_review',
            ocrApplied: false,
            piiSuspected: /patient/i.test(name),
            ...(dup ? { duplicateOfItemId: dup.id } : {}),
          };
          b.items.push(item);
          ids.push(item.id);
        }
        b.status = 'review';
        return HttpResponse.json({ itemIds: ids });
      }),
    ),
    http.post(`*${API}/import-items/:id/confirm`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const item = find(params.id as string);
        const body = (await request.json()) as { title: string; classificationCode: string };
        const doc = await biz.documents.create(contextOf(request), {
          type: 'legacy',
          title: body.title,
          module: 'm0',
          language: 'fr',
          classificationCode: body.classificationCode || 'CORE-POL',
          source: { kind: 'blank' },
        });
        item.status = 'confirmed';
        item.confirmedDocumentId = doc.id;
        return HttpResponse.json({ documentId: doc.id });
      }),
    ),
    http.post(`*${API}/import-items/:id/exclude`, ({ request, params }) =>
      guardedResponse(request, async () => {
        find(params.id as string).status = 'excluded';
        return new HttpResponse(null, { status: 204 });
      }),
    ),
    http.post(`*${API}/imports/:id/close`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const b = batches.get(params.id as UUID);
        if (!b) throw new BiovigilError('NOT_FOUND', 'errors.import.batch_not_found');
        if (b.items.some((i) => i.status !== 'confirmed' && i.status !== 'excluded')) {
          throw new BiovigilError('VALIDATION', 'errors.import.items_pending');
        }
        const doc = await biz.documents.create(contextOf(request), {
          type: 'validation_record',
          title: `Procès-verbal de transfert ${String(b.number)}`,
          module: 'm0',
          language: 'fr',
          classificationCode: 'CORE-POL',
          source: { kind: 'blank' },
        });
        Object.assign(b, {
          status: 'completed',
          transferRecordDocumentId: doc.id,
          completedAt: new Date().toISOString(),
        });
        return HttpResponse.json({ transferRecordDocumentId: doc.id });
      }),
    ),
  ];
}
