/**
 * Paramètres d'un canal hors CESG (lots M6-17 à M6-19) : destinataires courriel, numéros de
 * télécopieur et URL du portail. **Vides par défaut** (aucune adresse réelle de Santé Canada
 * n'est préréglée) et validés ici ; modification motivée et auditée (`config_change`).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { m6UpdateChannelBodySchema } from '@biovigil/contracts/m6';
import { BiovigilError } from '@biovigil/contracts';
import { EMAIL_ADDRESS_PATTERN, validateFaxNumbers } from '@biovigil/gateway';
import { audit, m6Fail, m6Ref, parseM6Input, write, type M6Platform } from '../common/platform.js';
import type { ChannelConfigRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** Refus d'une valeur de paramètre (chemin seulement, jamais la valeur). */
function invalid(path: string): never {
  throw new BiovigilError('VALIDATION', 'm6.errors.invalid_input', {
    issues: [`${path}:invalid_string`],
  });
}

/** Paramètres des canaux. */
export class ChannelConfigService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  /** Vrai si le corps ne porte que des paramètres hors mode (destinataires, portail, activation). */
  static isSettingsUpdate(raw: unknown): boolean {
    return typeof raw === 'object' && raw !== null && !('mode' in raw);
  }

  /** `PUT /channels/{id}` (paramètres hors mode). */
  async update(ctx: RequestContext, id: UUID, raw: unknown): Promise<ChannelConfigRow> {
    const body = parseM6Input(m6UpdateChannelBodySchema, raw);
    const before = await this.store.getChannel(id);
    if (!before) m6Fail('CHANNEL_DISABLED', { channelId: id });
    const emails = body.recipients?.emails;
    const faxes = body.recipients?.faxNumbers;
    if (emails?.some((e) => !EMAIL_ADDRESS_PATTERN.test(e))) {
      invalid('recipients.emails');
    }
    if (faxes && faxes.length > 0 && validateFaxNumbers(faxes).invalid > 0) {
      invalid('recipients.faxNumbers');
    }
    if (body.portalUrl && !body.portalUrl.startsWith('https://')) {
      invalid('portalUrl');
    }
    const next: ChannelConfigRow = {
      ...before,
      ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
      ...(body.recipients
        ? {
            recipients: {
              ...(emails ? { emails: [...new Set(emails)] } : {}),
              ...(faxes ? { faxNumbers: [...new Set(faxes)] } : {}),
            },
          }
        : {}),
      ...(body.portalUrl !== undefined ? { portalUrl: body.portalUrl } : {}),
    };
    return write(this.p, ctx, 'm6.channel.configure', undefined, async (tctx) => {
      await this.store.saveChannel(tctx, next);
      await audit(this.p, tctx, {
        action: 'config_change',
        entity: m6Ref('channel_config', id),
        before: {
          enabled: before.enabled,
          emailCount: before.recipients?.emails?.length ?? 0,
          faxCount: before.recipients?.faxNumbers?.length ?? 0,
          portalUrl: before.portalUrl ?? null,
        },
        after: {
          enabled: next.enabled,
          emailCount: next.recipients?.emails?.length ?? 0,
          faxCount: next.recipients?.faxNumbers?.length ?? 0,
          portalUrl: next.portalUrl ?? null,
        },
        reason: body.reason,
      });
      return next;
    });
  }
}
