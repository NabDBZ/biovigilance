/**
 * Incidents techniques vers la qualité (lot M0-57 ; REQ-M0-051 ; Annexe 11 §4.13) : après trois
 * échecs consécutifs d'un même composant pour une même clé de corrélation (ex. rendu PDF/A d'une
 * version), publie `core.system.incident_detected` avec la gravité et l'identifiant de
 * corrélation. L'événement ne porte aucune PII (composant et gravité sont des codes).
 *
 * @packageDocumentation
 */
import { coreSystemIncidentDetected } from '@biovigil/contracts';

/** Publication de l'événement (outbox). */
export type PublishIncident = (payload: {
  component: string;
  severity: string;
  correlationId: string;
}) => Promise<void> | void;

/** Nombre d'échecs consécutifs avant incident. */
export const INCIDENT_FAILURE_THRESHOLD = 3;

/** Compteur d'échecs consécutifs par composant et corrélation. */
export class IncidentReporter {
  private readonly failures = new Map<string, number>();
  private readonly reported = new Set<string>();

  constructor(
    private readonly publish: PublishIncident,
    private readonly threshold = INCIDENT_FAILURE_THRESHOLD,
  ) {}

  /** Consigne un échec ; retourne `true` si l'incident vient d'être publié. */
  async failure(
    component: string,
    correlationId: string,
    severity: 'major' | 'critical' = 'major',
  ): Promise<boolean> {
    const key = `${component}|${correlationId}`;
    const n = (this.failures.get(key) ?? 0) + 1;
    this.failures.set(key, n);
    if (n < this.threshold || this.reported.has(key)) return false;
    this.reported.add(key);
    await this.publish(
      coreSystemIncidentDetected.payload.parse({ component, severity, correlationId }),
    );
    return true;
  }

  /** Un succès remet le compteur à zéro. */
  success(component: string, correlationId: string): void {
    const key = `${component}|${correlationId}`;
    this.failures.delete(key);
    this.reported.delete(key);
  }
}
