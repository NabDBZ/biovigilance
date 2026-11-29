/**
 * Fabrique du module métier M5 (veille et homologations) pour le registre `BUSINESS_MODULES`.
 *
 * M5 dépend de services de M0 que la coquille n'expose pas encore sous `CORE_SERVICE_TOKENS`
 * (signatures, échéances, tâches, documents, stockage, référentiels, transactions, trace des
 * recherches) : demande de contrat `2026-11-29-m5-api-d6.md`. Tant qu'ils manquent, la fabrique
 * n'expose que le manifeste (permissions, règles, événements, indicateurs) et signale que les
 * routes ne sont pas montées : jamais de montage partiel silencieux.
 *
 * @packageDocumentation
 */
import { CORE_SERVICE_TOKENS } from '@biovigil/contracts';
import { M5_API_MANIFEST } from '../m5-regwatch/common/manifest.js';
import type { BusinessModuleFactory } from './index.js';

/** Jetons de M0 requis par la plateforme de M5. */
export const M5_REQUIRED_TOKENS = [
  CORE_SERVICE_TOKENS.audit,
  CORE_SERVICE_TOKENS.events,
  CORE_SERVICE_TOKENS.authz,
  CORE_SERVICE_TOKENS.esign,
  CORE_SERVICE_TOKENS.deadlines,
  CORE_SERVICE_TOKENS.tasks,
  CORE_SERVICE_TOKENS.documents,
  CORE_SERVICE_TOKENS.storage,
  CORE_SERVICE_TOKENS.settings,
  CORE_SERVICE_TOKENS.referentials,
  CORE_SERVICE_TOKENS.pii,
  CORE_SERVICE_TOKENS.clock,
  CORE_SERVICE_TOKENS.transactions,
  'biovigil:SearchRecordService',
] as const;

/** Fabrique de M5 : manifeste seul tant que la plateforme de M0 n'est pas exposée. */
export const m5Module: BusinessModuleFactory = (ctx) => {
  ctx.warn(
    'M5 : routes /api/v1/m5 non montées (services de M0 non exposés : esign, échéances, tâches, ' +
      'documents, stockage, référentiels, transactions, trace des recherches) ; manifeste enregistré',
  );
  return { manifest: M5_API_MANIFEST };
};
