/**
 * Contrôleurs de M6 ajoutés lot après lot (récepteur AS2, paquets). Séparés du module pour que
 * chaque lot n'ajoute qu'une entrée.
 *
 * @packageDocumentation
 */
import type { Type } from '@nestjs/common';
import { AckContentController } from './acknowledgements/ack-content.controller.js';
import { ProfileController } from './profile/profile.controller.js';
import { PackagesController } from './packages/packages.controller.js';
import { RepWatchController } from './watch/rep-watch.controller.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { ReconciliationController } from './reconciliation/reconciliation.controller.js';
import { OutagesController } from './outages/outages.controller.js';
import { OffCesgController } from './channels/channels.controller.js';
import { M6JobsController } from './jobs/jobs.controller.js';

/** Contrôleurs des lots suivants. */
export const M6_EXTRA_CONTROLLERS: Type[] = [
  AckContentController,
  ProfileController,
  PackagesController,
  OffCesgController,
  OutagesController,
  ReconciliationController,
  DashboardController,
  RepWatchController,
  M6JobsController,
];
