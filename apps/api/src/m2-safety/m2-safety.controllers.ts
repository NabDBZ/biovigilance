/**
 * Contrôleurs de M2 montés par {@link M2SafetyModule} (une ligne par lot).
 *
 * @packageDocumentation
 */
import type { Type } from '@nestjs/common';
import { CompilationController } from './compilation/compilation.controller.js';
import { ExposureController } from './exposure/exposure.controller.js';
import { ReportDocumentController } from './reports/document.controller.js';
import { ReportsController } from './reports/workflow/reports.controller.js';
import { HcRequestsController } from './hc-requests/hc-requests.controller.js';
import { SignalsController } from './signals/signals.controller.js';
import { NoticesController } from './significant-change/notices.controller.js';
import { ForeignActionsController } from './foreign-actions/foreign-actions.controller.js';
import { ReferenceController } from './reference/reference.controller.js';
import { ReportLockController } from './reports/scheduler/scheduler.controller.js';
import { M2JobsController } from './jobs/jobs.controller.js';
import { DetectionController } from './detection/detection.controller.js';
import { SafetyMeetingsController } from './meetings/meetings.controller.js';
import { ForeignWatchController } from './foreign-watch/foreign-watch.controller.js';
import { RmpController } from './rmp/rmp.controller.js';
import { RiskCommunicationsController } from './risk-comms/risk-comms.controller.js';
import { DashboardController } from './dashboard/dashboard.controller.js';

/** Contrôleurs de M2. */
export const M2_CONTROLLERS: readonly Type[] = [
  ReferenceController,
  ReportLockController,
  ExposureController,
  CompilationController,
  ReportDocumentController,
  ReportsController,
  HcRequestsController,
  SignalsController,
  NoticesController,
  ForeignActionsController,
  M2JobsController,
  DetectionController,
  SafetyMeetingsController,
  ForeignWatchController,
  RmpController,
  RiskCommunicationsController,
  DashboardController,
];
