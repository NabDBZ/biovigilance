// M7-02 : schéma Prisma de la qualité — migration rejouée sur une base jetable.
// REQ-M7-027 (déviation planifiée approuvée avant application ; CAPA close après vérification
// de l'efficacité), REQ-M7-024 (saisie rétrospective vérifiée par une seconde personne),
// REQ-M7-033 (demande d'inspecteur ≤ 72 h). Données 100 % synthétiques (préfixe SYNTH).
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  connect,
  createScratchDb,
  hasDatabase,
  migrateDeploy,
  pgError,
  uuid7,
  type ScratchDb,
} from '../helpers.js';

const REF = { qa: uuid7(0x7101), pv: uuid7(0x7102) } as const;
let counter = 0x7a00;
const nextId = () => uuid7((counter += 1));

describe.skipIf(!hasDatabase)('M7-02 Prisma : qualité (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;

  beforeAll(async () => {
    db = await createScratchDb('m7_quality');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at) VALUES
         ($1, 'https://login.example.test', 'synth-m7q-qa', 'synth-qa@exemple.test', 'SYNTH QA', now()),
         ($2, 'https://login.example.test', 'synth-m7q-pv', 'synth-pv@exemple.test', 'SYNTH PV', now())`,
      [REF.qa, REF.pv],
    );
  }, 120_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  async function deviation(planned: boolean): Promise<string> {
    const id = nextId();
    await c.query(
      `INSERT INTO m7_deviation (id, number, planned, source, description, detected_at, owner_id, updated_at)
       VALUES ($1, $2, $3, 'process', 'SYNTH écart', now(), $4, now())`,
      [id, `BIO-DEV-2027-${String(counter).slice(-4)}`, planned, REF.qa],
    );
    return id;
  }

  it('REQ-M7-027 : une déviation planifiée n’est appliquée qu’après approbation', async () => {
    const id = await deviation(true);
    expect(
      await pgError(c.query(`UPDATE m7_deviation SET applied_at = now() WHERE id = $1`, [id])),
    ).toContain('m7_deviation_planned_chk');
    await c.query(
      `UPDATE m7_deviation SET approved_before_at = now() - interval '1 hour', applied_at = now() WHERE id = $1`,
      [id],
    );
  });

  it('REQ-M7-027 : une CAPA n’est close qu’après une vérification d’efficacité concluante', async () => {
    const dev = await deviation(false);
    const id = nextId();
    await c.query(
      `INSERT INTO m7_capa (id, number, source_type, source_id, action_type, description, owner_id, due_at,
         effectiveness_criteria, updated_at)
       VALUES ($1, 'BIO-CAPA-2027-0001', 'deviation', $2, 'corrective', 'SYNTH', $3, now(), 'SYNTH', now())`,
      [id, dev, REF.qa],
    );
    expect(
      await pgError(c.query(`UPDATE m7_capa SET status = 'closed' WHERE id = $1`, [id])),
    ).toContain('m7_capa_closed_chk');
    await c.query(
      `UPDATE m7_capa SET status = 'closed', effectiveness_checked_at = now(), effective = true WHERE id = $1`,
      [id],
    );
    expect(await pgError(c.query(`DELETE FROM m7_capa WHERE id = $1`, [id]))).toMatch(/BIOVIGIL/);
  });

  it('REQ-M7-024 : la saisie rétrospective est vérifiée par une seconde personne', async () => {
    const act = nextId();
    await c.query(
      `INSERT INTO m7_continuity_activation (id, level, started_at, declared_by_id, reason, updated_at)
       VALUES ($1, 'N3', now(), $2, 'SYNTH panne', now())`,
      [act, REF.qa],
    );
    const e = nextId();
    await c.query(
      `INSERT INTO m7_retro_entry (id, activation_id, entity_ref, entered_by_id, entered_at)
       VALUES ($1, $2, 'm1:icsr_case:synth', $3, now())`,
      [e, act, REF.pv],
    );
    expect(
      await pgError(
        c.query(
          `UPDATE m7_retro_entry SET verified_by_id = $2, verified_at = now() WHERE id = $1`,
          [e, REF.pv],
        ),
      ),
    ).toContain('m7_retro_entry_verify_chk');
    await c.query(
      `UPDATE m7_retro_entry SET verified_by_id = $2, verified_at = now() WHERE id = $1`,
      [e, REF.qa],
    );
  });

  it('REQ-M7-033 : une demande d’inspecteur est due dans au plus 72 h', async () => {
    const insp = nextId();
    await c.query(
      `INSERT INTO m7_inspection_event (id, authority, status, updated_at) VALUES ($1, 'HC_GVP', 'in_progress', now())`,
      [insp],
    );
    const req = (hours: number) =>
      c.query(
        `INSERT INTO m7_inspector_request (id, inspection_id, requested_at, description, assignee_id, due_at, provided_refs, updated_at)
         VALUES ($1, $2, '2026-12-07T15:00:00Z', 'SYNTH demande', $3, timestamptz '2026-12-07T15:00:00Z' + make_interval(hours => $4), '{}', now())`,
        [nextId(), insp, REF.pv, hours],
      );
    expect(await pgError(req(73))).toContain('m7_inspector_request_chk');
    await req(72);
  });
});
