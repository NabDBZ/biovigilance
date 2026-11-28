/**
 * Notifications internes et courriel (M0 §7.1.10 ; implémentation `packages/notifications`).
 *
 * Les paramètres de gabarit n'acceptent que des types sûrs ({@link SafeParam}) : aucune chaîne
 * libre, donc jamais de PII dans un courriel (`CLAUDE.md` §2).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import type {
  EntityRef,
  IsoInstant,
  ModuleCode,
  Page,
  PageRequest,
  RequestContext,
  TxClient,
  UUID,
} from './common.js';
import type { NotificationChannel } from './enums.js';
import type { Recipient } from './deadlines.js';

/** Paramètre sûr d'un gabarit de notification : référence métier, date, compte ou clé i18n. */
export const SafeParam = z.union([
  z
    .object({ kind: z.literal('ref'), value: z.string().regex(/^BIO-[A-Z]+-\d{4}-\d{4,6}$/) })
    .strict(),
  z.object({ kind: z.literal('date'), value: z.string().datetime() }).strict(),
  z.object({ kind: z.literal('count'), value: z.number().int().nonnegative() }).strict(),
  /** Clé i18n. */
  z.object({ kind: z.literal('enum'), value: z.string().regex(/^[a-z0-9_.]+$/) }).strict(),
]);

/** Valeur d'un {@link SafeParam}. */
export type SafeParamValue = z.infer<typeof SafeParam>;

/** Gabarit de notification déclaré par un module. */
export interface NotificationTemplateDef {
  code: string;
  module: ModuleCode;
  channels: NotificationChannel[];
  params: Record<string, 'ref' | 'date' | 'count' | 'enum'>;
  subjectKey: string;
  bodyKey: string;
}

/** Entrée de `NotificationService.notify`. */
export interface NotifyInput {
  template: string;
  to: Recipient[];
  params: Record<string, SafeParamValue>;
  entity?: EntityRef;
}

/** Élément de la boîte de réception. */
export interface InboxItem {
  id: UUID;
  template: string;
  rendered: string;
  entity?: EntityRef;
  createdAt: IsoInstant;
  readAt?: IsoInstant;
}

/** Service de notifications. */
export interface NotificationService {
  notify(
    ctx: RequestContext & { tx?: TxClient },
    input: NotifyInput,
  ): Promise<{ notificationIds: UUID[] }>;
  markRead(ctx: RequestContext, ids: UUID[]): Promise<void>;
  inbox(ctx: RequestContext, page: PageRequest): Promise<Page<InboxItem>>;
}
