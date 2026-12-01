/**
 * Jetons et fournisseurs Nest de la réception (lot M1-15). La boîte PV (Microsoft Graph), le
 * dépôt des pièces jointes (stockage M0) et le registre d'ingestion sont fournis par la coquille.
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { IntakeService } from '../validity/intake.service.js';
import {
  MailboxIngestService,
  type IntakeAttachmentStore,
  type IntakeIngestLedger,
  type MailboxReader,
} from './mailbox.js';
import { IntakeReceptionService } from './reception.service.js';

/** Jetons d'injection de la réception. */
export const M1_INTAKE_TOKENS = {
  reception: 'biovigil:m1:IntakeReceptionService',
  mailbox: 'biovigil:m1:MailboxIngestService',
  mailboxReader: 'biovigil:m1:MailboxReader',
  attachments: 'biovigil:m1:IntakeAttachmentStore',
  ledger: 'biovigil:m1:IntakeIngestLedger',
} as const;

/** Dépendances de la réception fournies par la coquille. */
export interface M1IntakeConfig {
  mailbox: MailboxReader;
  attachments: IntakeAttachmentStore;
  ledger: IntakeIngestLedger;
}

/** Fournisseurs de la réception. */
export function intakeProviders(config: M1IntakeConfig): Provider[] {
  return [
    { provide: M1_INTAKE_TOKENS.mailboxReader, useValue: config.mailbox },
    { provide: M1_INTAKE_TOKENS.attachments, useValue: config.attachments },
    { provide: M1_INTAKE_TOKENS.ledger, useValue: config.ledger },
    {
      provide: M1_INTAKE_TOKENS.reception,
      inject: [M1_TOKENS.platform, M1_TOKENS.intakes],
      useFactory: (p: M1Platform, intakes: IntakeService) => new IntakeReceptionService(p, intakes),
    },
    {
      provide: M1_INTAKE_TOKENS.mailbox,
      inject: [
        M1_TOKENS.platform,
        M1_INTAKE_TOKENS.reception,
        M1_INTAKE_TOKENS.mailboxReader,
        M1_INTAKE_TOKENS.attachments,
        M1_INTAKE_TOKENS.ledger,
      ],
      useFactory: (
        p: M1Platform,
        reception: IntakeReceptionService,
        mailbox: MailboxReader,
        attachments: IntakeAttachmentStore,
        ledger: IntakeIngestLedger,
      ) => new MailboxIngestService(p, reception, mailbox, attachments, ledger),
    },
  ];
}
