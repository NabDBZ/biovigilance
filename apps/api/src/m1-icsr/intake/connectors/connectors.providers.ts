/**
 * Fournisseurs Nest des connecteurs de réception (lot M1-16) et gestionnaire des événements de M4
 * et de M5 consommés par M1.
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { regwatchCvExtractLoaded } from '@biovigil/contracts/m5';
import {
  supplyComplaintAdverseEventDetected,
  supplyRsdIncidentDetected,
} from '@biovigil/contracts/m4';
import type { M1Flags } from '../../common/flags.js';
import type { M1Platform } from '../../common/platform.js';
import { M1_TOKENS } from '../../common/tokens.js';
import type { IcsrRepository } from '../../store/repository.js';
import type { IntakeService } from '../../validity/intake.service.js';
import {
  IntakeConnectors,
  type CvExtractIndex,
  type ImportFileSource,
} from './connectors.service.js';

/** Jetons des connecteurs. */
export const M1_CONNECTOR_TOKENS = {
  connectors: 'biovigil:m1:IntakeConnectors',
  config: 'biovigil:m1:ConnectorsConfig',
} as const;

/** Configuration des connecteurs (tous facultatifs : doublures). */
export interface M1ConnectorsConfig {
  files?: ImportFileSource;
  cvIndex?: CvExtractIndex;
}

/** Événements consommés par les connecteurs. */
export const M1_CONNECTOR_EVENTS = [
  supplyComplaintAdverseEventDetected.name,
  supplyRsdIncidentDetected.name,
  regwatchCvExtractLoaded.name,
] as const;

/** Applique un événement de M4 ou de M5 ; `false` s'il n'est pas consommé par ces connecteurs. */
export async function handleConnectorEvent(
  c: IntakeConnectors,
  ctx: RequestContext,
  name: string,
  payload: unknown,
  readCvAer: (objectKey: string) => Promise<string[] | undefined> = async () => undefined,
): Promise<boolean> {
  if (name === supplyComplaintAdverseEventDetected.name) {
    const p = supplyComplaintAdverseEventDetected.payload.parse(payload);
    await c.onQualityComplaint(ctx, {
      complaintId: p.complaintId as UUID,
      number: p.number,
      receivedAt: p.receivedAt,
    });
    return true;
  }
  if (name === supplyRsdIncidentDetected.name) {
    const p = supplyRsdIncidentDetected.payload.parse(payload);
    await c.onRsdIncidentDetected(ctx, {
      incidentId: p.incidentId as UUID,
      knowledgeAt: p.knowledgeAt,
    });
    return true;
  }
  if (name === regwatchCvExtractLoaded.name) {
    const p = regwatchCvExtractLoaded.payload.parse(payload);
    await c.onCvExtract(
      ctx,
      { runId: p.runId as UUID, coverageTo: p.coverageTo },
      await readCvAer(p.objectKey),
    );
    return true;
  }
  return false;
}

/** Fournisseurs des connecteurs. */
export function connectorProviders(config: M1ConnectorsConfig = {}): Provider[] {
  return [
    {
      provide: M1_CONNECTOR_TOKENS.connectors,
      inject: [M1_TOKENS.platform, M1_TOKENS.intakes, M1_TOKENS.repository, M1_TOKENS.flags],
      useFactory: (p: M1Platform, intakes: IntakeService, repo: IcsrRepository, flags: M1Flags) =>
        new IntakeConnectors(p, intakes, repo, { ...config, flags }),
    },
  ];
}
