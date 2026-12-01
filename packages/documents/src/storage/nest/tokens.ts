/**
 * Jetons d'injection du module Nest des fichiers.
 *
 * @packageDocumentation
 */
import { CORE_SERVICE_TOKENS, type RequestContext } from '@biovigil/contracts';

/** Jeton de l'`ObjectStore` (`CORE_SERVICE_TOKENS.storage`, contrats 0.3.0). */
export const FILES_OBJECT_STORE = CORE_SERVICE_TOKENS.storage;

/** Jeton du résolveur de contexte de requête (fourni par `apps/api`, lot M0-09/M0-13). */
export const FILES_CONTEXT_RESOLVER = 'biovigil:files:RequestContextResolver';

/**
 * Construit le `RequestContext` d'une requête HTTP authentifiée ; lève une `BiovigilError`
 * (`UNAUTHENTICATED` ou `FORBIDDEN`) sans session valide.
 */
export type RequestContextResolver = (req: unknown) => RequestContext | Promise<RequestContext>;
