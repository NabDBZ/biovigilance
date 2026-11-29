/**
 * Services de M7, construits sur la même plateforme et le même dépôt (module Nest, banc d'essai,
 * consommateurs d'événements du travailleur).
 *
 * @packageDocumentation
 */
import { CapaService } from './capa/capa.service.js';
import { ChangesService } from './changes/changes.service.js';
import type { M7Platform } from './common/platform.js';
import { DossiersService } from './dashboards/dossiers.service.js';
import { ManualTestsService } from './manual-tests/manual-tests.service.js';
import { SystemsService } from './systems/systems.service.js';
import { ContinuityService } from './continuity/continuity.service.js';
import { GvpDashboardService } from './dashboards/gvp-dashboard.service.js';
import { InspectorService } from './inspector/inspector.service.js';
import { InspectionsService } from './inspections/inspections.service.js';
import { IncidentsService } from './privacy/incidents/incidents.service.js';
import { EfvpService } from './privacy/efvp/efvp.service.js';
import { ReviewsService } from './reviews/reviews.service.js';
import { AuditsService } from './audits/audits.service.js';
import { SuppliersService } from './suppliers/suppliers.service.js';
import { PersonnelService } from './personnel/personnel.service.js';
import { TrainingService } from './training/training.service.js';
import { SopsService } from './sops/sops.service.js';
import { DeviationsService } from './deviations/deviations.service.js';
import { ValidationService } from './releases/validation.service.js';
import type { M7Store } from './store/store.js';

/** Services de M7. */
export interface M7Services {
  validation: ValidationService;
  changes: ChangesService;
  deviations: DeviationsService;
  capas: CapaService;
  sops: SopsService;
  training: TrainingService;
  personnel: PersonnelService;
  suppliers: SuppliersService;
  audits: AuditsService;
  reviews: ReviewsService;
  efvp: EfvpService;
  incidents: IncidentsService;
  inspections: InspectionsService;
  inspector: InspectorService;
  dashboards: GvpDashboardService;
  continuity: ContinuityService;
  systems: SystemsService;
  manualTests: ManualTestsService;
  dossiers: DossiersService;
}

/** Clés des services (une par jeton de {@link M7_TOKENS}). */
export const M7_SERVICE_KEYS = [
  'validation',
  'changes',
  'deviations',
  'capas',
  'sops',
  'training',
  'personnel',
  'suppliers',
  'audits',
  'reviews',
  'efvp',
  'incidents',
  'inspections',
  'inspector',
  'dashboards',
  'continuity',
  'systems',
  'manualTests',
  'dossiers',
] as const satisfies readonly (keyof M7Services)[];

/** Construit les services de M7. */
export function createM7Services(p: M7Platform, store: M7Store): M7Services {
  const validation = new ValidationService(p, store);
  const changes = new ChangesService(p, store);
  const deviations = new DeviationsService(p, store);
  const capas = new CapaService(p, store);
  const sops = new SopsService(p, store);
  const training = new TrainingService(p, store, sops);
  const personnel = new PersonnelService(p, store);
  const suppliers = new SuppliersService(p, store);
  const audits = new AuditsService(p, store, capas);
  const reviews = new ReviewsService(p, store, deviations);
  const efvp = new EfvpService(p, store);
  const incidents = new IncidentsService(p, store);
  const inspections = new InspectionsService(p, store, capas);
  const inspector = new InspectorService(p, store, inspections);
  const dashboards = new GvpDashboardService(p, store, personnel);
  const continuity = new ContinuityService(p, store, deviations);
  const systems = new SystemsService(p, store);
  const manualTests = new ManualTestsService(p, store, deviations);
  const dossiers = new DossiersService(p, store);
  return {
    validation,
    changes,
    deviations,
    capas,
    sops,
    training,
    personnel,
    suppliers,
    audits,
    reviews,
    efvp,
    incidents,
    inspections,
    inspector,
    dashboards,
    continuity,
    systems,
    manualTests,
    dossiers,
  };
}
