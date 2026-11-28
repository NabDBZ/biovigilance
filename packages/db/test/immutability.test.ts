// Tables en ajout seulement (M0 §5.1, §12.2 « Immuabilité technique ») : REQ-M0-021, REQ-M0-022.
// Les déclencheurs refusent UPDATE/DELETE/TRUNCATE pour tous les rôles (y compris le propriétaire) ;
// le rôle applicatif biovigil_app n'a en plus aucun privilège UPDATE/DELETE (REVOKE).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  ZERO_HASH,
  connect,
  createScratchDb,
  fakeHash,
  hasDatabase,
  migrateDeploy,
  pgError,
  uuid7,
  type ScratchDb,
} from './helpers.js';

describe.skipIf(!hasDatabase)('immuabilité des tables en ajout seulement', () => {
  let db: ScratchDb;
  let c: pg.Client;
  let seq = 0;
  let lastHash = ZERO_HASH;

  async function insertAudit(): Promise<void> {
    seq += 1;
    const hash = fakeHash(seq);
    await c.query(
      `INSERT INTO audit_events (id, seq, at, actor_type, actor_id, action, module, entity_type, entity_id,
         changed_paths, correlation_id, prev_hash, hash)
       VALUES ($1, $2, now(), 'system', $3, 'create', 'm0', 'core.test', $4, '{}', 'corr-test', $5, $6)`,
      [uuid7(1000 + seq), seq, uuid7(1), uuid7(2), lastHash, hash],
    );
    lastHash = hash;
  }

  beforeAll(async () => {
    db = await createScratchDb('immut');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await insertAudit();
    await insertAudit();
  });

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    await c.query('RESET ROLE');
  });

  describe('audit_events', () => {
    it('refuse UPDATE, même pour le propriétaire du schéma', async () => {
      const msg = await pgError(c.query(`UPDATE audit_events SET reason = 'altéré' WHERE seq = 1`));
      expect(msg).toContain('BIOVIGIL_APPEND_ONLY');
    });

    it('refuse DELETE', async () => {
      expect(await pgError(c.query(`DELETE FROM audit_events WHERE seq = 1`))).toContain(
        'BIOVIGIL_APPEND_ONLY',
      );
    });

    it('refuse TRUNCATE', async () => {
      expect(await pgError(c.query(`TRUNCATE audit_events`))).toContain('BIOVIGIL_APPEND_ONLY');
    });

    it('refuse UPDATE et DELETE au rôle applicatif par REVOKE (permission refusée)', async () => {
      await c.query('SET ROLE biovigil_app');
      expect(await pgError(c.query(`UPDATE audit_events SET reason = 'x'`))).toMatch(
        /permission denied/,
      );
      expect(await pgError(c.query(`DELETE FROM audit_events`))).toMatch(/permission denied/);
    });

    it("permet l'ajout par le rôle applicatif", async () => {
      await c.query('SET ROLE biovigil_app');
      await insertAudit();
      const { rows } = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM audit_events`);
      expect(Number(rows[0]!.n)).toBe(seq);
    });

    it('refuse un maillon dont prev_hash ne suit pas le dernier événement', async () => {
      const msg = await pgError(
        c.query(
          `INSERT INTO audit_events (id, seq, actor_type, actor_id, action, module, entity_type, entity_id,
             changed_paths, correlation_id, prev_hash, hash)
           VALUES ($1, $2, 'system', $3, 'create', 'm0', 'core.test', $3, '{}', 'c', $4, $5)`,
          [uuid7(9001), seq + 1, uuid7(1), ZERO_HASH, fakeHash(9001)],
        ),
      );
      expect(msg).toContain('BIOVIGIL_AUDIT_CHAIN');
    });

    it('refuse un seq non croissant', async () => {
      const msg = await pgError(
        c.query(
          `INSERT INTO audit_events (id, seq, actor_type, actor_id, action, module, entity_type, entity_id,
             changed_paths, correlation_id, prev_hash, hash)
           VALUES ($1, 1, 'system', $2, 'create', 'm0', 'core.test', $2, '{}', 'c', $3, $4)`,
          [uuid7(9002), uuid7(1), lastHash, fakeHash(9002)],
        ),
      );
      expect(msg).toContain('BIOVIGIL_AUDIT_CHAIN');
    });

    it('refuse un hachage mal formé', async () => {
      const msg = await pgError(
        c.query(
          `INSERT INTO audit_events (id, seq, actor_type, actor_id, action, module, entity_type, entity_id,
             changed_paths, correlation_id, prev_hash, hash)
           VALUES ($1, $2, 'system', $3, 'create', 'm0', 'core.test', $3, '{}', 'c', $4, 'PAS-UN-HACHAGE')`,
          [uuid7(9003), seq + 1, uuid7(1), lastHash],
        ),
      );
      expect(msg).toMatch(/audit_events_hash_format_chk|value too long/);
    });
  });

  describe('auth_events et deadline_reminders', () => {
    beforeAll(async () => {
      await c.query(
        `INSERT INTO auth_events (type, detail) VALUES ('login_failure', '{"synthetic": true}')`,
      );
      await c.query(
        `INSERT INTO deadlines (id, rule_code, rule_version, rule_snapshot, module, entity_type, entity_id, day0,
           due_at, updated_at)
         VALUES ($1, 'CORE_TEST_RULE', 1, '{}', 'm0', 'core.test', $2, '2026-11-28', now(), now())`,
        [uuid7(3001), uuid7(2)],
      );
      await c.query(
        `INSERT INTO deadline_reminders (id, deadline_id, kind, offset_label, recipients)
         VALUES ($1, $2, 'reminder', 'J-5', '{}')`,
        [uuid7(3002), uuid7(3001)],
      );
    });

    for (const table of ['auth_events', 'deadline_reminders']) {
      it(`${table} : UPDATE, DELETE et TRUNCATE refusés`, async () => {
        const col = table === 'auth_events' ? 'session_id' : 'kind';
        expect(await pgError(c.query(`UPDATE ${table} SET ${col} = 'x'`))).toContain(
          'BIOVIGIL_APPEND_ONLY',
        );
        expect(await pgError(c.query(`DELETE FROM ${table}`))).toContain('BIOVIGIL_APPEND_ONLY');
        expect(await pgError(c.query(`TRUNCATE ${table}`))).toContain('BIOVIGIL_APPEND_ONLY');
        await c.query('SET ROLE biovigil_app');
        expect(await pgError(c.query(`UPDATE ${table} SET ${col} = 'x'`))).toMatch(
          /permission denied/,
        );
      });
    }
  });

  describe('signatures', () => {
    const userId = uuid7(4000);

    async function versionWithSignature(n: number, status: string): Promise<string> {
      const docId = uuid7(4100 + n);
      const verId = uuid7(4200 + n);
      const sigId = uuid7(4300 + n);
      await c.query(
        `INSERT INTO classification_nodes (id, code, title_fr, title_en, default_retention_class, default_confidentiality)
         VALUES ($1, $2, 'Nœud test', 'Test node', 'DEFAULT_UNCLASSIFIED', 'internal') ON CONFLICT DO NOTHING`,
        [uuid7(4001), 'TEST-01'],
      );
      await c.query(
        `INSERT INTO documents (id, number, type, title, module, language, confidentiality, classification_node_id,
           retention_class_code, owner_user_id, created_by, updated_at)
         VALUES ($1, $2, 'sop', 'PNF synthétique', 'm0', 'fr', 'internal', $3, 'DEFAULT_UNCLASSIFIED', $4, $4, now())`,
        [docId, `BIO-DOC-2026-90000${n}`, uuid7(4001), userId],
      );
      await c.query(
        `INSERT INTO document_versions (id, document_id, version, major, minor, status, content_format, created_by, updated_at)
         VALUES ($1, $2, '1.0', 1, 0, $3, 'tiptap_json', $4, now())`,
        [verId, docId, status, userId],
      );
      await c.query(
        `INSERT INTO signatures (id, document_version_id, signer_user_id, signer_printed_name, meaning,
           meaning_statement_fr, meaning_statement_en, auth_method, auth_time, signed_hash, audit_event_id)
         VALUES ($1, $2, $3, 'Signataire fictif', 'reviewed', 'J''ai revu', 'I reviewed', 'oidc_reauth_mfa', now(), $4, $5)`,
        [sigId, verId, userId, fakeHash(42), uuid7(1001)],
      );
      return sigId;
    }

    it('refuse DELETE et la modification des champs signés', async () => {
      const sig = await versionWithSignature(1, 'in_review');
      expect(await pgError(c.query(`DELETE FROM signatures WHERE id = $1`, [sig]))).toContain(
        'BIOVIGIL_APPEND_ONLY',
      );
      expect(
        await pgError(
          c.query(`UPDATE signatures SET signed_hash = $2 WHERE id = $1`, [sig, fakeHash(43)]),
        ),
      ).toContain('BIOVIGIL_APPEND_ONLY');
      expect(await pgError(c.query(`TRUNCATE signatures CASCADE`))).toContain(
        'BIOVIGIL_APPEND_ONLY',
      );
    });

    it("permet une seule invalidation avant l'état signed (rôle applicatif, privilège par colonne)", async () => {
      const sig = await versionWithSignature(2, 'in_review');
      await c.query('SET ROLE biovigil_app');
      await c.query(
        `UPDATE signatures SET invalidated_at = now(), invalidation_reason = 'Rejet en revue' WHERE id = $1`,
        [sig],
      );
      expect(
        await pgError(
          c.query(
            `UPDATE signatures SET invalidated_at = now(), invalidation_reason = 'encore' WHERE id = $1`,
            [sig],
          ),
        ),
      ).toContain('BIOVIGIL_APPEND_ONLY');
      expect(await pgError(c.query(`DELETE FROM signatures WHERE id = $1`, [sig]))).toMatch(
        /permission denied/,
      );
    });

    it('refuse l’invalidation quand la version est signée', async () => {
      const sig = await versionWithSignature(3, 'signed');
      expect(
        await pgError(
          c.query(
            `UPDATE signatures SET invalidated_at = now(), invalidation_reason = 'non' WHERE id = $1`,
            [sig],
          ),
        ),
      ).toContain('BIOVIGIL_APPEND_ONLY');
    });

    it('refuse une méthode d’authentification autre que oidc_reauth_mfa', async () => {
      const msg = await pgError(
        c.query(
          `INSERT INTO signatures (id, document_version_id, signer_user_id, signer_printed_name, meaning,
             meaning_statement_fr, meaning_statement_en, auth_method, auth_time, signed_hash, audit_event_id)
           VALUES ($1, $2, $3, 'X', 'approved', 'a', 'a', 'password', now(), $4, $5)`,
          [uuid7(4999), uuid7(4201), userId, fakeHash(44), uuid7(1001)],
        ),
      );
      expect(msg).toContain('signatures_auth_method_chk');
    });
  });

  describe('event_outbox', () => {
    it('permet de marquer un événement publié, puis le fige ; DELETE toujours refusé', async () => {
      const id = uuid7(5001);
      await c.query(
        `INSERT INTO event_outbox (id, name, schema_version, payload, correlation_id)
         VALUES ($1, 'core.test.created', 1, '{}', 'corr')`,
        [id],
      );
      await c.query('SET ROLE biovigil_app');
      expect(
        await pgError(c.query(`UPDATE event_outbox SET payload = '{"x":1}' WHERE id = $1`, [id])),
      ).toContain('BIOVIGIL_APPEND_ONLY');
      await c.query(
        `UPDATE event_outbox SET attempts = attempts + 1, published_at = now() WHERE id = $1`,
        [id],
      );
      expect(
        await pgError(c.query(`UPDATE event_outbox SET attempts = 9 WHERE id = $1`, [id])),
      ).toContain('BIOVIGIL_APPEND_ONLY');
      expect(await pgError(c.query(`DELETE FROM event_outbox WHERE id = $1`, [id]))).toMatch(
        /permission denied/,
      );
      await c.query('RESET ROLE');
      expect(await pgError(c.query(`DELETE FROM event_outbox WHERE id = $1`, [id]))).toContain(
        'BIOVIGIL_APPEND_ONLY',
      );
    });
  });
});
