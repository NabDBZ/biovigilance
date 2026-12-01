/**
 * Montage de la confidentialité et de la sécurité (demande de contrat
 * `2026-12-01-m0-confidentialite-montage`) :
 *
 * - `GET /api/v1/m0/privacy-notice` (REQ-M0-053) ;
 * - détecteur de signaux Loi 25 alimenté par l'audit (démasquages `view_pii`, exports) et par les
 *   échecs de connexion ; publication par l'outbox (`core.security.privacy_incident_suspected`),
 *   notification sans PII au rôle `privacy_officer` ;
 * - `IncidentReporter` autour du moteur PDF/A (`core.system.incident_detected`) ;
 * - durcissement HTTP (`applySecurityHardening`, voir `bootstrap.ts`).
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Module, type DynamicModule } from '@nestjs/common';
import {
  BiovigilError,
  CORE_SERVICE_TOKENS,
  coreSecurityPrivacyIncidentSuspected,
  coreSystemIncidentDetected,
  m0Api,
  type NotificationService,
  type RequestContext,
  type SettingsService,
} from '@biovigil/contracts';
import type { PdfRenderer } from '@biovigil/documents/render/pdf';
import { SYSTEM_ACTOR_ID } from '@biovigil/events';
import { RequireAccess } from '@biovigil/identity/guard';
import type { PrismaClient } from '@prisma/client';
import { buildPrivacyNotice, type PrivacyOfficerSetting } from '../privacy/notice.js';
import { PrivacySignalDetector, type PrivacyObservation } from '../privacy/signals.js';
import { IncidentReporter } from '../security/incident-reporter.js';
import type { AuditObserver, PlatformServices } from './index.js';

const PRIVACY_DB = 'biovigil:api:privacy:db';

/** Contexte système des publications du détecteur et du rapporteur. */
function systemContext(job: string): RequestContext {
  return {
    actor: { kind: 'system', id: SYSTEM_ACTOR_ID, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: `job:${job}:${crypto.randomUUID()}`,
  };
}

/** Page « Confidentialité » : titre et coordonnées du responsable (aucune valeur inventée). */
@Controller('api/v1/m0')
export class PrivacyNoticeController {
  constructor(
    @Inject(PRIVACY_DB) private readonly db: PrismaClient,
    @Inject(CORE_SERVICE_TOKENS.settings) private readonly settings: SettingsService,
  ) {}

  @Get('privacy-notice')
  @RequireAccess('session')
  async notice() {
    let setting: PrivacyOfficerSetting | null = null;
    try {
      setting = await this.settings.get('privacy.officer');
    } catch (error) {
      // Sans valeur approuvée, la lecture échoue (`NOT_FOUND`) : la page l'indique.
      if (!(error instanceof BiovigilError) || error.code !== 'NOT_FOUND') throw error;
    }
    const person = setting
      ? await this.db.person.findFirst({
          where: { id: setting.personId, deletedAt: null },
          select: { fullName: true },
        })
      : null;
    return m0Api.privacyNoticeResponseSchema.parse(buildPrivacyNotice(setting, person));
  }
}

/** Module de la route `privacy-notice`. */
@Module({})
export class PrivacyNoticeModule {
  static forRoot(db: PrismaClient): DynamicModule {
    return {
      module: PrivacyNoticeModule,
      controllers: [PrivacyNoticeController],
      providers: [{ provide: PRIVACY_DB, useValue: db }],
    };
  }
}

/**
 * Surveillance des signaux Loi 25. Construit avant la plateforme (l'observateur d'audit en fait
 * partie) ; `bind` relie ensuite le bus et les notifications.
 */
export class PrivacyMonitor {
  private platform: PlatformServices | undefined;
  private notifications: NotificationService | undefined;
  private readonly detector: PrivacySignalDetector;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(private readonly now: () => Date = () => new Date()) {
    this.detector = new PrivacySignalDetector(
      async (payload) => {
        const platform = this.platform;
        if (!platform) return;
        await platform.transactions.run(systemContext('privacy-signal'), (tx) =>
          platform.events.publish(tx, coreSecurityPrivacyIncidentSuspected, payload),
        );
      },
      async (note) => {
        const notifications = this.notifications;
        if (!notifications) return;
        await notifications.notify(systemContext('privacy-signal'), {
          template: 'core.privacy_signal',
          to: [{ role: 'privacy_officer' }],
          params: {
            signal: { kind: 'enum', value: `core.privacy.signals.${note.signal}` },
            count: { kind: 'count', value: note.count },
            window: { kind: 'count', value: note.windowMinutes },
          },
        });
      },
    );
  }

  /** Relie le bus d'événements et les notifications (disponibles après la construction). */
  bind(deps: { platform?: PlatformServices; notifications?: NotificationService }): void {
    if (deps.platform) this.platform = deps.platform;
    if (deps.notifications) this.notifications = deps.notifications;
  }

  /** Observateur d'audit : démasquages (`view_pii`) et exports. Jamais de valeur PII. */
  readonly onAudit: AuditObserver = (ctx, input) => {
    const kind =
      input.action === 'view_pii' ? 'unmask' : input.action === 'export' ? 'export' : undefined;
    if (!kind) return;
    this.observe({
      kind,
      at: this.now(),
      ...(ctx.actor.kind === 'user' ? { userId: ctx.actor.id } : {}),
      recordId: input.entity.id,
    });
  };

  /** Observation d'un échec de connexion. */
  failedLogin(): void {
    this.observe({ kind: 'failed_login', at: this.now() });
  }

  private observe(obs: PrivacyObservation): void {
    // Chaînée : le détecteur n'est pas réentrant ; une erreur de publication n'interrompt rien.
    this.pending = this.pending.then(() => this.detector.observe(obs)).catch(() => undefined);
  }

  /** Attend les observations en cours (tests, arrêt). */
  async settled(): Promise<void> {
    await this.pending;
  }
}

/**
 * Enveloppe le moteur PDF/A : trois échecs consécutifs sur un même fichier publient
 * `core.system.incident_detected` (REQ-M0-051). Un succès remet le compteur à zéro.
 */
export function reportingRenderer(
  renderer: PdfRenderer,
  getPlatform: () => PlatformServices | undefined,
): PdfRenderer {
  const reporter = new IncidentReporter(async (payload) => {
    const platform = getPlatform();
    if (!platform) return;
    await platform.transactions.run(systemContext('incident'), (tx) =>
      platform.events.publish(tx, coreSystemIncidentDetected, payload),
    );
  });
  return {
    name: renderer.name,
    version: () => renderer.version(),
    async convertDocxToPdfA(input) {
      try {
        const out = await renderer.convertDocxToPdfA(input);
        reporter.success('pdf_render', input.fileName);
        return out;
      } catch (error) {
        await reporter.failure('pdf_render', input.fileName).catch(() => false);
        throw error;
      }
    },
  };
}
