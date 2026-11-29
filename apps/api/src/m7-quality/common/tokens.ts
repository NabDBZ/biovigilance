/**
 * Jetons d'injection Nest de M7.
 *
 * @packageDocumentation
 */

/** Jetons d'injection de M7. */
export const M7_TOKENS = {
  platform: 'biovigil:m7:Platform',
  store: 'biovigil:m7:Store',
  services: 'biovigil:m7:Services',
  validation: 'biovigil:m7:ValidationService',
  changes: 'biovigil:m7:ChangesService',
  deviations: 'biovigil:m7:DeviationsService',
  capas: 'biovigil:m7:CapaService',
  sops: 'biovigil:m7:SopsService',
  training: 'biovigil:m7:TrainingService',
  personnel: 'biovigil:m7:PersonnelService',
  suppliers: 'biovigil:m7:SuppliersService',
  audits: 'biovigil:m7:AuditsService',
  reviews: 'biovigil:m7:ReviewsService',
  efvp: 'biovigil:m7:EfvpService',
  incidents: 'biovigil:m7:IncidentsService',
  inspections: 'biovigil:m7:InspectionsService',
  inspector: 'biovigil:m7:InspectorService',
  dashboards: 'biovigil:m7:DashboardsService',
  continuity: 'biovigil:m7:ContinuityService',
  systems: 'biovigil:m7:SystemsService',
  manualTests: 'biovigil:m7:ManualTestsService',
  dossiers: 'biovigil:m7:DossiersService',
} as const;
