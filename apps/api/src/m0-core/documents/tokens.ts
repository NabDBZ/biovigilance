/**
 * Jetons d'injection du dépôt documentaire dans l'API.
 *
 * @packageDocumentation
 */

/** Dépôt documentaire (`DocumentRepository`). */
export const DOCUMENT_REPOSITORY = 'biovigil:api:DocumentRepository';

/** Cycle de vie des versions (`DocumentLifecycle`). */
export const DOCUMENT_LIFECYCLE = 'biovigil:api:DocumentLifecycle';

/** Service documentaire complet (`PrismaDocumentService`, contrat `DocumentService`). */
export const DOCUMENT_SERVICE = 'biovigil:api:DocumentService';

/** Rendu final et exports (`PdfRenditionService`, `null` sans moteur PDF/A). */
export const DOCUMENT_RENDITIONS = 'biovigil:api:PdfRenditionService';

/** File de rendu en processus (`InProcessRenditionQueue`, `null` sans moteur PDF/A). */
export const DOCUMENT_RENDITION_QUEUE = 'biovigil:api:RenditionQueue';

/** Registre des champs fusionnés (`MergeFieldRegistry`, `null` sans registre). */
export const DOCUMENT_MERGE_REGISTRY = 'biovigil:api:MergeFieldRegistry';
