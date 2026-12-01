/**
 * Signaux d'incident de confidentialité (lot M0-53 ; REQ-M0-056 ; Loi 25, art. 3.5 à 3.7).
 *
 * Détecte, sur une fenêtre glissante, quatre signaux : démasquages massifs, exports massifs,
 * échecs de connexion répétés, accès hors des heures de travail. Un signal publie
 * `core.security.privacy_incident_suspected` (vers M7, qui tient le registre) et notifie le
 * responsable de la protection des renseignements personnels **sans PII** : seuls le type de
 * signal, le nombre, la fenêtre et l'identifiant (UUID) de l'utilisateur circulent.
 *
 * Seuils : `unmask` 20 enregistrements en 10 minutes (spec M0 §13). Les autres seuils sont des
 * valeurs prudentes **à confirmer** par le responsable (QO) et réglables par paramètre.
 *
 * @packageDocumentation
 */
import { coreSecurityPrivacyIncidentSuspected } from '@biovigil/contracts';

/** Type de signal (contrat de l'événement). */
export type PrivacySignal = 'mass_unmask' | 'mass_export' | 'failed_logins' | 'off_hours_access';

/** Seuils de détection. */
export interface PrivacySignalThresholds {
  windowMinutes: number;
  /** Démasquages distincts dans la fenêtre : signal au-delà (« plus de 20 »). */
  massUnmask: number;
  /** Exports dans la fenêtre (prudent, à confirmer). */
  massExport: number;
  /** Échecs de connexion dans la fenêtre (prudent, à confirmer). */
  failedLogins: number;
  /** Heures de travail locales (HE) : accès à des PII en dehors → signal. */
  workdayStartHour: number;
  workdayEndHour: number;
}

/** Valeurs par défaut (prudentes). */
export const DEFAULT_PRIVACY_THRESHOLDS: PrivacySignalThresholds = {
  windowMinutes: 10,
  massUnmask: 20,
  massExport: 5,
  failedLogins: 5,
  workdayStartHour: 6,
  workdayEndHour: 21,
};

/** Observation d'un accès (jamais de valeur PII). */
export interface PrivacyObservation {
  kind: 'unmask' | 'export' | 'failed_login' | 'pii_access';
  userId?: string;
  at: Date;
  /** Enregistrement concerné (UUID) : démasquages comptés par enregistrement distinct. */
  recordId?: string;
}

/** Publication de l'événement (bus transactionnel). */
export type PublishSuspected = (payload: {
  signal: PrivacySignal;
  userId?: string;
  count: number;
  windowMinutes: number;
}) => Promise<void> | void;

/** Notification au responsable : aucun détail PII. */
export type NotifyOfficer = (note: {
  signal: PrivacySignal;
  count: number;
  windowMinutes: number;
}) => Promise<void> | void;

const KIND_SIGNAL: Record<PrivacyObservation['kind'], PrivacySignal | null> = {
  unmask: 'mass_unmask',
  export: 'mass_export',
  failed_login: 'failed_logins',
  pii_access: null,
};

function torontoHour(d: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(d),
  );
}

/** Détecteur à fenêtre glissante, un signal par (type, utilisateur) et fenêtre. */
export class PrivacySignalDetector {
  private readonly events: PrivacyObservation[] = [];
  private readonly lastSignalAt = new Map<string, number>();

  constructor(
    private readonly publish: PublishSuspected,
    private readonly notify: NotifyOfficer,
    private readonly thresholds: PrivacySignalThresholds = DEFAULT_PRIVACY_THRESHOLDS,
  ) {}

  /** Enregistre une observation ; retourne les signaux émis. */
  async observe(obs: PrivacyObservation): Promise<PrivacySignal[]> {
    const t = this.thresholds;
    const windowMs = t.windowMinutes * 60_000;
    this.events.push(obs);
    const cutoff = obs.at.getTime() - windowMs;
    while (this.events.length > 0 && (this.events[0]?.at.getTime() ?? 0) < cutoff) {
      this.events.shift();
    }
    const emitted: PrivacySignal[] = [];
    const mine = this.events.filter((e) => e.userId === obs.userId && e.kind === obs.kind);
    const signal = KIND_SIGNAL[obs.kind];
    if (signal) {
      const count =
        obs.kind === 'unmask'
          ? new Set(mine.map((e) => e.recordId ?? e.at.toISOString())).size
          : mine.length;
      const limit =
        obs.kind === 'unmask'
          ? t.massUnmask
          : obs.kind === 'export'
            ? t.massExport
            : t.failedLogins;
      if (count > limit && (await this.emit(signal, obs, count))) emitted.push(signal);
    }
    const hour = torontoHour(obs.at);
    const offHours = hour < t.workdayStartHour || hour >= t.workdayEndHour;
    if (obs.kind !== 'failed_login' && offHours) {
      if (await this.emit('off_hours_access', obs, 1)) emitted.push('off_hours_access');
    }
    return emitted;
  }

  private async emit(
    signal: PrivacySignal,
    obs: PrivacyObservation,
    count: number,
  ): Promise<boolean> {
    const key = `${signal}:${obs.userId ?? '-'}`;
    const last = this.lastSignalAt.get(key);
    const windowMs = this.thresholds.windowMinutes * 60_000;
    if (last !== undefined && obs.at.getTime() - last < windowMs) return false;
    this.lastSignalAt.set(key, obs.at.getTime());
    const payload = coreSecurityPrivacyIncidentSuspected.payload.parse({
      signal,
      ...(obs.userId ? { userId: obs.userId } : {}),
      count,
      windowMinutes: this.thresholds.windowMinutes,
    });
    await this.publish(payload);
    await this.notify({ signal, count, windowMinutes: this.thresholds.windowMinutes });
    return true;
  }
}
