/**
 * Gabarits de notification : ceux de M0 et le registre des gabarits déclarés par les manifestes
 * (`manifest.notificationTemplates`). Un gabarit n'accepte que des paramètres **sûrs**
 * (`SafeParam` : référence `BIO-…`, date, compte, clé i18n) et ses textes sont des clés i18n
 * FR/EN de `@biovigil/i18n` (aucun texte en dur, `CLAUDE.md` §2).
 *
 * Contrôles à l'enregistrement : code `<module>.<nom>` du module déclarant (`core.` pour M0),
 * canaux connus, types de paramètres connus, clés de sujet et de corps présentes en FR et en EN.
 *
 * @packageDocumentation
 */
import { hasMessage } from '@biovigil/i18n';
import {
  BiovigilError,
  type BiovigilModuleManifest,
  type ModuleCode,
  type NotificationTemplateDef,
} from '@biovigil/contracts';

/** Rappel d'échéance (M0 §6.1) : règle (clé i18n de son titre) et échéance. */
export const CORE_DEADLINE_REMINDER: NotificationTemplateDef = {
  code: 'core.deadline_reminder',
  module: 'm0',
  channels: ['in_app', 'email'],
  params: { rule: 'enum', dueAt: 'date' },
  subjectKey: 'core.notifications.templates.deadline_reminder.subject',
  bodyKey: 'core.notifications.templates.deadline_reminder.body',
};

/** Escalade d'échéance (niveaux 1 à 3). */
export const CORE_DEADLINE_ESCALATED: NotificationTemplateDef = {
  code: 'core.deadline_escalated',
  module: 'm0',
  channels: ['in_app', 'email'],
  params: { rule: 'enum', dueAt: 'date', level: 'count' },
  subjectKey: 'core.notifications.templates.deadline_escalated.subject',
  bodyKey: 'core.notifications.templates.deadline_escalated.body',
};

/** Résumé quotidien des notifications (courriel seulement). */
export const CORE_DAILY_DIGEST: NotificationTemplateDef = {
  code: 'core.daily_digest',
  module: 'm0',
  channels: ['email'],
  params: { count: 'count' },
  subjectKey: 'core.notifications.templates.daily_digest.subject',
  bodyKey: 'core.notifications.templates.daily_digest.body',
};

/** Gabarits de M0 (à déclarer dans `manifest.notificationTemplates` de M0). */
export const CORE_NOTIFICATION_TEMPLATES: readonly NotificationTemplateDef[] = [
  CORE_DEADLINE_REMINDER,
  CORE_DEADLINE_ESCALATED,
  CORE_DAILY_DIGEST,
];

const PARAM_KINDS = new Set(['ref', 'date', 'count', 'enum']);
const CHANNELS = new Set(['in_app', 'email']);

/** Préfixe obligatoire du code d'un gabarit. */
export function templatePrefixFor(module: ModuleCode): string {
  return module === 'm0' ? 'core.' : `${module}.`;
}

function invalid(code: string, problem: string): BiovigilError {
  return new BiovigilError('VALIDATION', 'errors.notifications.invalid_template', {
    template: code,
    problem,
  });
}

/** Registre des gabarits. */
export class NotificationTemplateRegistry {
  private readonly byCode = new Map<string, NotificationTemplateDef>();

  constructor(
    manifests: readonly Pick<BiovigilModuleManifest, 'module' | 'notificationTemplates'>[] = [],
    core: readonly NotificationTemplateDef[] = CORE_NOTIFICATION_TEMPLATES,
  ) {
    for (const t of core) this.register('m0', t);
    for (const m of manifests) {
      for (const t of m.notificationTemplates ?? []) {
        // Les gabarits de M0 peuvent figurer aussi dans son manifeste.
        if (m.module === 'm0' && this.byCode.get(t.code) === t) continue;
        this.register(m.module, t);
      }
    }
  }

  private register(module: ModuleCode, t: NotificationTemplateDef): void {
    const code = String(t?.code);
    if (!/^(core|m[1-7])\.[a-z][a-z0-9_]*$/.test(code)) throw invalid(code, 'code');
    if (t.module !== module || !code.startsWith(templatePrefixFor(module))) {
      throw invalid(code, 'module');
    }
    if (t.channels.length === 0 || t.channels.some((c) => !CHANNELS.has(c))) {
      throw invalid(code, 'channels');
    }
    for (const [name, kind] of Object.entries(t.params)) {
      if (!/^[a-z][A-Za-z0-9]*$/.test(name) || !PARAM_KINDS.has(kind)) {
        throw invalid(code, `params.${name}`);
      }
    }
    for (const key of [t.subjectKey, t.bodyKey]) {
      if (!hasMessage('fr', key) || !hasMessage('en', key)) throw invalid(code, 'i18n');
    }
    if (this.byCode.has(code)) {
      throw new BiovigilError('CONFLICT', 'errors.notifications.duplicate_template', {
        template: code,
      });
    }
    this.byCode.set(code, t);
  }

  /** Gabarit enregistré ; lève `VALIDATION` sinon. */
  get(code: string): NotificationTemplateDef {
    const t = this.byCode.get(code);
    if (!t) {
      throw new BiovigilError('VALIDATION', 'errors.notifications.unknown_template', {
        template: String(code),
      });
    }
    return t;
  }

  has(code: string): boolean {
    return this.byCode.has(code);
  }

  list(): NotificationTemplateDef[] {
    return [...this.byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
  }
}
