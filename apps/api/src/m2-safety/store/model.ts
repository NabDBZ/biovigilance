/**
 * Enregistrements de M2 : projection des modèles Prisma de `schema/m2.prisma` (M2-01) où les
 * dates civiles sont des chaînes `AAAA-MM-JJ`, les horodatages des chaînes ISO UTC et les décimaux
 * des chaînes. Les relations Prisma ne sont pas portées (chaque entité est lue par son dépôt).
 *
 * @packageDocumentation
 */
import type { Prisma } from '@prisma/client';
import type * as P from '@prisma/client';

type Scalar<T> = T extends Date ? string : T extends Prisma.Decimal ? string : T;
/** Champ projeté : les JSON restent `JsonValue`, dates et décimaux deviennent des chaînes. */
type Field<T> = [Prisma.JsonValue] extends [T] ? T : Scalar<T>;

/** Projection d'un modèle Prisma en enregistrement M2. */
export type Rec<T> = { [K in keyof T]: Field<T[K]> };

/** Modèles de M2 par nature d'enregistrement. */
export interface M2Models {
  referenceDate: P.M2ReferenceDate;
  schedule: P.M2ReportingSchedule;
  exposure: P.M2ExposureDataset;
  report: P.M2PeriodicReport;
  snapshot: P.M2CompilationSnapshot;
  hcRequest: P.M2HcRequest;
  signal: P.M2Signal;
  signalAction: P.M2SignalAction;
  detectionRule: P.M2DetectionRule;
  detectionRun: P.M2DetectionRun;
  meeting: P.M2SafetyMeeting;
  foreignAuthority: P.M2ForeignAuthority;
  foreignWatchRun: P.M2ForeignWatchRun;
  foreignWatchItem: P.M2ForeignWatchItem;
  foreignAction: P.M2ForeignAction;
  notice: P.M2SignificantChangeNotice;
  rmp: P.M2RiskManagementPlan;
  concern: P.M2SafetyConcern;
  commitment: P.M2RmpCommitment;
  riskComm: P.M2RiskCommunication;
}

/** Nature d'un enregistrement de M2. */
export type M2Kind = keyof M2Models;

/** Enregistrement d'une nature donnée. */
export type M2Rec<K extends M2Kind> = Rec<M2Models[K]>;

/** Modèle Prisma (nom DMMF) et type d'entité (`m2_*`) par nature. */
export const M2_KINDS: Readonly<Record<M2Kind, { model: string; entityType: string }>> = {
  referenceDate: { model: 'M2ReferenceDate', entityType: 'm2_reference_date' },
  schedule: { model: 'M2ReportingSchedule', entityType: 'm2_reporting_schedule' },
  exposure: { model: 'M2ExposureDataset', entityType: 'm2_exposure_dataset' },
  report: { model: 'M2PeriodicReport', entityType: 'm2_periodic_report' },
  snapshot: { model: 'M2CompilationSnapshot', entityType: 'm2_compilation_snapshot' },
  hcRequest: { model: 'M2HcRequest', entityType: 'm2_hc_request' },
  signal: { model: 'M2Signal', entityType: 'm2_signal' },
  signalAction: { model: 'M2SignalAction', entityType: 'm2_signal_action' },
  detectionRule: { model: 'M2DetectionRule', entityType: 'm2_detection_rule' },
  detectionRun: { model: 'M2DetectionRun', entityType: 'm2_detection_run' },
  meeting: { model: 'M2SafetyMeeting', entityType: 'm2_safety_meeting' },
  foreignAuthority: { model: 'M2ForeignAuthority', entityType: 'm2_foreign_authority' },
  foreignWatchRun: { model: 'M2ForeignWatchRun', entityType: 'm2_foreign_watch_run' },
  foreignWatchItem: { model: 'M2ForeignWatchItem', entityType: 'm2_foreign_watch_item' },
  foreignAction: { model: 'M2ForeignAction', entityType: 'm2_foreign_action' },
  notice: { model: 'M2SignificantChangeNotice', entityType: 'm2_significant_change_notice' },
  rmp: { model: 'M2RiskManagementPlan', entityType: 'm2_risk_management_plan' },
  concern: { model: 'M2SafetyConcern', entityType: 'm2_safety_concern' },
  commitment: { model: 'M2RmpCommitment', entityType: 'm2_rmp_commitment' },
  riskComm: { model: 'M2RiskCommunication', entityType: 'm2_risk_communication' },
};

export type ReferenceDateRecord = M2Rec<'referenceDate'>;
export type ScheduleRecord = M2Rec<'schedule'>;
export type ExposureRecord = M2Rec<'exposure'>;
export type ReportRecord = M2Rec<'report'>;
export type SnapshotRecord = M2Rec<'snapshot'>;
export type HcRequestRecord = M2Rec<'hcRequest'>;
export type SignalRecord = M2Rec<'signal'>;
export type SignalActionRecord = M2Rec<'signalAction'>;
export type ForeignAuthorityRecord = M2Rec<'foreignAuthority'>;
export type ForeignWatchRunRecord = M2Rec<'foreignWatchRun'>;
export type ForeignWatchItemRecord = M2Rec<'foreignWatchItem'>;
export type ForeignActionRecord = M2Rec<'foreignAction'>;
export type NoticeRecord = M2Rec<'notice'>;
export type RmpRecord = M2Rec<'rmp'>;
export type ConcernRecord = M2Rec<'concern'>;
export type CommitmentRecord = M2Rec<'commitment'>;
export type RiskCommRecord = M2Rec<'riskComm'>;
