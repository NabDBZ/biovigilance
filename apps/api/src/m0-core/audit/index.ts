/**
 * Endpoints REST de la piste d'audit dans l'API (`@biovigil/audit/nest`, lot M0-19), montés sous
 * `/api/v1/m0` : `audit-events`, `audit-events/entity/…`, `audit-events/exports`,
 * `audit-chain/verify`, `auth-events`.
 *
 * Le contrôleur du paquet ne déclare pas d'accès : l'API déclare `session` (identité exigée par la
 * garde globale) ; chaque gestionnaire contrôle ensuite sa permission (`core.audit.read`,
 * `core.audit.export`, `core.audit.verify_chain`) avec `AuthzService`, ressource comprise.
 *
 * @packageDocumentation
 */
import type { DynamicModule } from '@nestjs/common';
import { AuditApiModule, AuditController } from '@biovigil/audit/nest';
import type { AuditApiService } from '@biovigil/audit';
import { RequireAccess, readRequestContext } from '@biovigil/identity/guard';
import type { RequestContext } from '@biovigil/contracts';

RequireAccess('session')(AuditController);

/** `RequestContext` de service d'une requête (ou `undefined` si elle est anonyme). */
export function serviceContextOf(req: unknown): RequestContext | undefined {
  const http = readRequestContext(req);
  if (!http?.actor) return undefined;
  return { actor: http.actor, locale: http.locale, correlationId: http.correlationId };
}

/** Module Nest des endpoints de l'audit. */
export function auditApiModule(service: AuditApiService): DynamicModule {
  return AuditApiModule.forRoot({ service, contextResolver: serviceContextOf });
}
