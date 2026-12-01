/**
 * Contrôleurs REST de M1 livrés par les lots (`/api/v1/m1/...`), à monter par l'agent
 * d'intégration dans la coquille `apps/api` (`controllers` du module, gardes RBAC et filtre
 * d'erreurs de la coquille). Chaque contrôleur exige les fournisseurs de son lot
 * (`M1IcsrModuleConfig.meddra`, `.intake`…).
 *
 * @packageDocumentation
 */
import { AggregateController } from './aggregate/aggregate.controller.js';
import { CasesController } from './cases/cases.controller.js';
import { CausalityController } from './causality/causality.controller.js';
import { IntakeReceptionController } from './intake/intake.controller.js';
import { LiteratureController } from './intake/literature/literature.controller.js';
import { NullificationController } from './nullification/nullification.controller.js';
import { M4BridgeController } from './m4-bridge/m4-bridge.controller.js';
import { DuplicatesController } from './duplicates/duplicates.controller.js';
import { FollowUpController } from './followup/followup.controller.js';
import { ConnectorsController } from './intake/connectors/connectors.controller.js';
import { PartnerController } from './partners/partner.controller.js';
import { ExportController } from './exports/export.controller.js';
import { DashboardController } from './dashboards/dashboard.controller.js';
import { RsiController } from './rsi/rsi.controller.js';
import { LifecycleController } from './cases/lifecycle.controller.js';
import { FallbackController } from './fallback/fallback.controller.js';
import { MeddraController } from './meddra/meddra.controller.js';
import { MeddraUpversionController } from './meddra/upversion/upversion.controller.js';
import { NarrativeController } from './narrative/narrative.controller.js';
import { SubmissionController } from './submission/submission.controller.js';

/** Contrôleurs de M1 (`AggregateController` d'abord : `cases/search` avant `cases/:id`). */
export const M1_CONTROLLERS = [
  AggregateController,
  CasesController,
  FallbackController,
  LifecycleController,
  RsiController,
  DashboardController,
  ExportController,
  PartnerController,
  ConnectorsController,
  FollowUpController,
  DuplicatesController,
  M4BridgeController,
  NullificationController,
  LiteratureController,
  IntakeReceptionController,
  MeddraController,
  MeddraUpversionController,
  NarrativeController,
  CausalityController,
  SubmissionController,
] as const;
