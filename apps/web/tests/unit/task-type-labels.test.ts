import { messages } from '@biovigil/i18n';
import { describe, expect, it } from 'vitest';
import { taskTypeKey } from '../../app/[locale]/(core)/tasks/_lib/queue';

// Types de tâches créés par les modules (`tasks.create`) : un libellé FR et EN chacun, sinon la
// file affichait le code brut (ex. `m6.reconciliation.review`, défaut du guide n° 5).
const TASK_TYPES = [
  'core.second_person_check',
  'core.deadline_late_justification',
  'core.signature_step',
  'core.import_review',
  'm1.milestone.triage',
  'm1.milestone.medical_review',
  'm1.milestone.ready_to_submit',
  'm1.deadline.downgrade_waiver',
  'm1.fallback_reconcile',
  'm1.followup_attempt_due',
  'm1.mailbox_read_failed',
  'm1.m4_alert_followup',
  'm1.nullification_proposed',
  'm1.message_ack_rejected',
  'm1.transmission_failed',
  'm1.intake_missing_criteria',
  'm2.deadline.late_justification',
  'm2.foreign_action.notify_m4',
  'm2.foreign_action.follow_up',
  'm2.foreign_watch.manual_review',
  'm2.hc_request.obtain_due_date',
  'm2.hc_request.respond_hearing',
  'm2.hc_request.escalation',
  'm2.ai_draft_review',
  'm3.manual_import',
  'm4.recall.follow_up',
  'm4.stakeholder.notify',
  'm5.refusal_analysis',
  'm5.regchange_assess',
  'm5.alert_follow_up',
  'm6.certificate.renew',
  'm6.reconciliation.review',
  'm6.reconciliation.anomaly',
  'm6.fallback.switch',
  'm6.dossier_id.request',
  'm6.manual.upload_package',
  'm6.rep.review_versions',
  'm6.email.send_manual',
  'm6.fax.send_manual',
  'm6.portal.record_proof',
  'm6.fda.contact_esg_helpdesk',
  'm6.cesg.contact_hc',
];

describe('libellés des types de tâches', () => {
  it.each(TASK_TYPES)('%s', (type) => {
    const key = taskTypeKey(type);
    expect(typeof messages.fr.core.work.taskTypes[key as never]).toBe('string');
    expect(typeof messages.en.core.work.taskTypes[key as never]).toBe('string');
  });
});
