/**
 * Accès aux sources de la rédaction assistée (IA-01 §6, lot L6) : détail d'un passage
 * (`GET /api/v1/m2/ai/passages/{passageId}`, validé par `aiSourcePassageDetailSchema`) et
 * localisation du PDF d'une source.
 *
 * Les détails sont mis en cache pour la durée de la page : le panneau Sources lit le titre des
 * sources et la visionneuse s'ouvre ensuite sans nouvel appel. Une erreur n'est jamais mise en
 * cache (« Réessayer » relance l'appel).
 *
 * @packageDocumentation
 */
import {
  aiSourcePassageDetailSchema,
  type AiSourceDocument,
  type AiSourcePassageDetail,
} from '@biovigil/contracts/ai';
import { apiBaseUrl, M2ApiError } from '../../_lib/api-client';
import { isPdfSource } from './model';

/** Lecture du détail d'un passage (injectable pour les tests et la démonstration). */
export type PassageLoader = (passageId: string) => Promise<AiSourcePassageDetail>;

/**
 * URL du PDF d'une source, ou `null` si la source n'a pas de PDF affichable (la visionneuse montre
 * alors le texte enregistré de la page, passage surligné).
 */
export type PdfLocator = (document: AiSourceDocument) => string | null;

/** Lit le détail d'un passage depuis l'API de M2 (réponse validée par le contrat). */
export async function fetchPassageDetail(passageId: string): Promise<AiSourcePassageDetail> {
  let response: Response;
  try {
    response = await fetch(
      `${apiBaseUrl()}/api/v1/m2/ai/passages/${encodeURIComponent(passageId)}`,
      {
        credentials: 'include',
        headers: { accept: 'application/json', 'x-correlation-id': crypto.randomUUID() },
      },
    );
  } catch {
    throw new M2ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      | { error?: { code?: string } }
      | undefined;
    throw new M2ApiError(
      body?.error?.code ?? (response.status === 404 ? 'NOT_FOUND' : 'UNKNOWN'),
      response.status,
    );
  }
  const parsed = aiSourcePassageDetailSchema.safeParse(await response.json());
  if (!parsed.success) throw new M2ApiError('CONTRACT', response.status);
  return parsed.data;
}

const cache = new Map<string, Promise<AiSourcePassageDetail>>();

/** {@link fetchPassageDetail} avec cache par passage (les erreurs ne sont pas conservées). */
export const loadPassageDetail: PassageLoader = (passageId) => {
  const hit = cache.get(passageId);
  if (hit) return hit;
  const promise = fetchPassageDetail(passageId);
  cache.set(passageId, promise);
  promise.catch(() => cache.delete(passageId));
  return promise;
};

/** Vide le cache des passages (tests, changement d'utilisateur). */
export function clearPassageCache(): void {
  cache.clear();
}

/**
 * Fichier PDF d'une source enregistrée. Route **proposée** par la demande de contrat
 * `docs/contract-requests/2026-12-04-ia-l6-visionneuse.md` (lecture auditée, `m2.ai_draft.read`) ;
 * tant qu'elle n'existe pas, la visionneuse se replie sur le texte enregistré de la page.
 */
export function aiSourceFileUrl(documentId: string): string {
  return `${apiBaseUrl()}/api/v1/m2/ai/sources/${encodeURIComponent(documentId)}/file`;
}

/** Copie filigranée d'un article (M3, `GET /api/v1/m3/copies/{id}/view`, consultation auditée). */
export function m3CopyViewUrl(copyId: string): string {
  return `${apiBaseUrl()}/api/v1/m3/copies/${encodeURIComponent(copyId)}/view`;
}

/** Localisation par défaut : le fichier de la source si elle a été extraite d'un PDF. */
export const defaultPdfLocator: PdfLocator = (document) =>
  isPdfSource(document) ? aiSourceFileUrl(document.id) : null;

/** Code d'erreur normalisé d'une erreur de chargement. */
export function errorCodeOf(error: unknown): string {
  return error instanceof M2ApiError ? error.code : 'UNKNOWN';
}
