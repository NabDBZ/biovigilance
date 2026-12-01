// M4-05 à M4-16 : verrous en base des migrations de M4 (M4 §5, §12-5) — rejoués sur une base
// jetable migrée et amorcée. REQ-M4-002 (lancement sans copie des communications),
// REQ-M4-040 (knowledge_at ≤ created_at), REQ-M4-050 (rapport mensuel non rapproché),
// REQ-M4-055/056 (destruction sans autorisation, témoins), REQ-M4-071 (aucune suppression).
// Données synthétiques.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { substances } from '../../seed/synthetic/data.js';
import { hasDatabase, pgError } from '../helpers.js';
import { openM4Db, type M4Db } from './fixtures.js';

describe.skipIf(!hasDatabase)('M4 : verrous en base (PostgreSQL)', () => {
  let t: M4Db;
  let lotId: string;
  let hhaId: string;
  let signatureId: string;

  beforeAll(async () => {
    t = await openM4Db('verrous');
    lotId = t.next();
    hhaId = t.next();
    await t.c.query(
      `INSERT INTO m4_lot (id, product_presentation_id, lot_number, expires_at) VALUES ($1, $2, 'SYNTH-L7', '2028-12-31')`,
      [lotId, t.presentationId],
    );
    await t.c.query(
      `INSERT INTO m4_health_hazard_assessment (id, number, source_type, hazard, exposed_population, probability, severity, medical_necessity, shortage_risk)
       VALUES ($1, 'BIO-ERS-2027-0001', 'licensor_notice', 'h', 'p', 'medium', 'serious', '{}', false)`,
      [hhaId],
    );
    const sig = await t.c.query<{ id: string }>('SELECT id FROM signatures LIMIT 1');
    signatureId = sig.rows[0]?.id ?? '';
  });
  afterAll(async () => {
    await t?.close();
  });

  it('@REQ-M4-002 un rappel ne passe pas à in_progress sans copie des communications envoyée', async () => {
    const recallId = t.next();
    await t.c.query(
      `INSERT INTO m4_recall (id, number, hha_id, recall_class, levels, reason, problem_identified_at, decision_at,
         planned_start_at, planned_end_at, causes_shortage, status, consignees_frozen_at)
       VALUES ($1, 'BIO-RAP-2027-0001', $2, 'I', '{wholesaler,hospital}', 'r', '2027-03-09T15:00Z', '2027-03-10T19:05Z',
         '2027-03-14T13:00Z', '2027-04-30T21:00Z', false, 'ready_to_launch', now())`,
      [recallId, hhaId],
    );
    expect(
      await pgError(
        t.c.query(`UPDATE m4_recall SET status = 'in_progress', started_at = now() WHERE id = $1`, [
          recallId,
        ]),
      ),
    ).toContain('M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY');
    expect(await pgError(t.c.query(`DELETE FROM m4_recall WHERE id = $1`, [recallId]))).toContain(
      'M4_NO_DELETE',
    );
    // Niveau détaillant exclu sans justification : refusé.
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_recall (id, number, hha_id, recall_class, levels, reason, problem_identified_at, decision_at,
             planned_start_at, planned_end_at, causes_shortage)
           VALUES ($1, 'BIO-RAP-2027-0002', $2, 'II', '{wholesaler}', 'r', now(), now(), now(), now(), false)`,
          [t.next(), hhaId],
        ),
      ),
    ).toContain('m4_recall_retail_justification_chk');
  });

  it('@REQ-M4-040 knowledge_at postérieur à la création refusé ; day0 ≤ knowledge_at', async () => {
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_rsd_incident (id, number, facility_licence_id, knowledge_at, day0_at, description)
           VALUES ($1, 'BIO-RSDINC-2027-0001', $2, now() + interval '1 hour', now() + interval '1 hour', 'd')`,
          [t.next(), t.licenceId],
        ),
      ),
    ).toContain('m4_rsd_incident_knowledge_chk');
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_rsd_incident (id, number, facility_licence_id, knowledge_at, day0_at, description)
           VALUES ($1, 'BIO-RSDINC-2027-0002', $2, now() - interval '2 hour', now() - interval '1 hour', 'd')`,
          [t.next(), t.licenceId],
        ),
      ),
    ).toContain('m4_rsd_incident_day0_chk');
  });

  it('@REQ-M4-050 un rapport mensuel avec un écart non rattaché ne peut pas être signé', async () => {
    const reportId = t.next();
    await t.c.query(
      `INSERT INTO m4_rsd_monthly_report (id, number, facility_licence_id, period, template_version, status)
       VALUES ($1, 'BIO-RSDRM-2027-01-X-V1', $2, '2027-01', 't', 'reconciling')`,
      [reportId, t.licenceId],
    );
    await t.c.query(
      `INSERT INTO m4_rsd_monthly_report_line (id, report_id, substance_id, unit, opening, received, produced, sold,
         imported, exported, destroyed, used, explained_losses, unexplained_or_theft, closing_theoretical,
         physical_count, variance, variance_incident_ids)
       VALUES ($1, $2, $3, 'units', 0, 500, 0, 120, 0, 0, 0, 0, 0, 0, 380, 370, -10, '{}')`,
      [t.next(), reportId, substances[0]!.id],
    );
    expect(
      await pgError(
        t.c.query(`UPDATE m4_rsd_monthly_report SET status = 'signed' WHERE id = $1`, [reportId]),
      ),
    ).toContain('M4_MONTHLY_UNRECONCILED_VARIANCE');
    // Ligne incohérente (théorique ≠ ouverture + mouvements) : refusée.
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_rsd_monthly_report_line (id, report_id, substance_id, unit, opening, received, produced, sold,
             imported, exported, destroyed, used, explained_losses, unexplained_or_theft, closing_theoretical,
             physical_count, variance, variance_incident_ids)
           VALUES ($1, $2, $3, 'mg', 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 4, 4, 0, '{}')`,
          [t.next(), reportId, substances[0]!.id],
        ),
      ),
    ).toContain('m4_rsd_monthly_report_line_balance_chk');
  });

  it('@REQ-M4-055 @REQ-M4-056 destruction : exécution sans autorisation et témoins identiques refusés', async () => {
    const id = t.next();
    await t.c.query(
      `INSERT INTO m4_destruction (id, number, facility_licence_id, mode, method, planned_at)
       VALUES ($1, 'BIO-DES-2027-0001', $2, 'onsite', 'm', now())`,
      [id, t.licenceId],
    );
    expect(
      await pgError(
        t.c.query(
          `UPDATE m4_destruction SET performed_at = now(), status = 'performed' WHERE id = $1`,
          [id],
        ),
      ),
    ).toContain('m4_destruction_authorized_chk');
    expect(
      await pgError(
        t.c.query(
          `UPDATE m4_destruction SET witness1_person_id = $2, witness2_person_id = $2 WHERE id = $1`,
          [id, t.personId],
        ),
      ),
    ).toContain('m4_destruction_witnesses_chk');
    void signatureId;
  });
});
