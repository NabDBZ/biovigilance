/**
 * Jetons d'injection du module Nest des fichiers.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';

/** Jeton de l'`ObjectStore` (même valeur que `CORE_SERVICE_TOKENS.storage` de `@biovigil/testing`). */
export const FILES_OBJECT_STORE = 'biovigil:ObjectStore';

/** Jeton du résolveur de contexte de requête (fourni par `apps/api`, lot M0-09/M0-13). */
export const FILES_CONTEXT_RESOLVER = 'biovigil:files:RequestContextResolver';

/**
 * Construit le `RequestContext` d'une requête HTTP authentifiée ; lève une `BiovigilError`
 * (`FORBIDDEN` ou `REAUTH_REQUIRED`) sans session valide.
 */
export type RequestContextResolver = (req: unknown) => RequestContext | Promise<RequestContext>;
