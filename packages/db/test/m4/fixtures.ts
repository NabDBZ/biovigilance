/**
 * Outils des tests de schéma de M4 : base jetable migrée et amorcée (données synthétiques), licence
 * RSD fictive d'installation, identifiants synthétiques. Aucune donnée réelle.
 */
import type pg from 'pg';
import { ids, products, userId } from '../../seed/synthetic/data.js';
import {
  connect,
  createScratchDb,
  migrateDeploy,
  runSeed,
  uuid7,
  type ScratchDb,
} from '../helpers.js';

export interface M4Db {
  db: ScratchDb;
  c: pg.Client;
  /** Licence RSD fictive (`regulatory_authorizations`, type `rsd_dealer_licence`). */
  licenceId: string;
  /** Présentation (DIN fictif) amorcée. */
  presentationId: string;
  /** Utilisateur synthétique (`qa`). */
  userId: string;
  /** Personne synthétique amorcée. */
  personId: string;
  /** Partenaire concédant amorcé. */
  partnerId: string;
  next(): string;
  close(): Promise<void>;
}

let counter = 0x4400;

/** Crée, migre et amorce une base jetable, puis ajoute une licence RSD fictive. */
export async function openM4Db(label: string): Promise<M4Db> {
  const db = await createScratchDb(`m4_${label}`);
  await migrateDeploy(db.url);
  await runSeed(db.url);
  const c = await connect(db.url);
  const presentationId = products[0]!.presentations[0]!.id;
  const holder = await c.query<{ id: string }>('SELECT id FROM organizations ORDER BY id LIMIT 1');
  const licenceId = uuid7(0x4401);
  await c.query(
    `INSERT INTO regulatory_authorizations (id, type, number, status, holder_organization_id, updated_at)
     VALUES ($1, 'rsd_dealer_licence', 'SYNTH-RSD-0001', 'active', $2, now())`,
    [licenceId, holder.rows[0]!.id],
  );
  return {
    db,
    c,
    licenceId,
    presentationId,
    userId: userId('qa'),
    personId: ids.seedId(ids.ID.person + 1),
    partnerId: ids.seedId(ids.ID.partner + 1),
    next: () => uuid7((counter += 1)),
    close: async () => {
      await c.end();
      await db.drop();
    },
  };
}
