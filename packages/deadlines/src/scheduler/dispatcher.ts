/**
 * Remise des rappels et escalades aux destinataires. Le travailleur planifié résout le
 * propriétaire (`{owner: true}`) puis confie l'alerte au répartiteur, **dans la transaction**
 * qui enregistre le rappel (`deadline_reminders`) : la notification n'existe que si le rappel
 * est enregistré.
 *
 * Le répartiteur par défaut ({@link RecipientOnlyDispatcher}) résout les destinataires sans rien
 * envoyer ; `apps/worker` branche celui de `@biovigil/notifications` (M0-47).
 *
 * @packageDocumentation
 */
import type {
  DeadlineView,
  IsoInstant,
  ModuleCode,
  RequestContext,
  TxClient,
  UUID,
} from '@biovigil/contracts';
import { PrismaRecipientResolver, txOf, type ResolvedRecipient } from '../service/db.js';

/** Alerte d'échéance à remettre. */
export interface DeadlineAlert {
  kind: 'reminder' | 'escalation';
  /** Libellé idempotent (`J-5`, `H-4`, `50%`…) ; pour une escalade, son décalage. */
  label: string;
  /** Niveau d'escalade (1 à 3). */
  level?: number;
  deadline: DeadlineView & { module: ModuleCode; titleKey: string };
  dueAt: IsoInstant;
  /** Destinataires, propriétaire déjà substitué. */
  to: ResolvedRecipient[];
}

/** Répartiteur des alertes. */
export interface DeadlineAlertDispatcher {
  dispatch(
    ctx: RequestContext & { tx: TxClient },
    alert: DeadlineAlert,
  ): Promise<{ recipientUserIds: UUID[] }>;
}

/** Résout les destinataires sans notifier (aucun canal branché). */
export class RecipientOnlyDispatcher implements DeadlineAlertDispatcher {
  constructor(private readonly resolver = new PrismaRecipientResolver()) {}

  async dispatch(
    ctx: RequestContext & { tx: TxClient },
    alert: DeadlineAlert,
  ): Promise<{ recipientUserIds: UUID[] }> {
    return { recipientUserIds: await this.resolver.resolve(txOf(ctx), alert.to) };
  }
}
