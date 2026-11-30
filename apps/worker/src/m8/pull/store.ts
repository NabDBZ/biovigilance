/**
 * Stockage des lectures d'agrégats (`m8_aggregate_pull`, `m8_fact_daily`) : le journal est en
 * ajout seulement ; les faits d'une lecture sont écrits avec leur `pull_id` et ne sont jamais
 * modifiés (une lecture plus récente s'ajoute, elle ne remplace pas).
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import type { M8Fact } from '@biovigil/contracts/m8';

/** Entrée du journal. */
export interface PullRecord {
  sourceModule: string;
  endpoint: string;
  paramsHash: string;
  asOf: string;
  status: 'succeeded' | 'failed' | 'not_served';
  rowCount: number;
  payloadSha256: string | null;
  errorCode: string | null;
}

/** Port de stockage des lectures. */
export interface PullStore {
  /** Une lecture réussie existe déjà pour ces paramètres (même `asOf` : reproductible). */
  hasSucceeded(
    sourceModule: string,
    endpoint: string,
    paramsHash: string,
    asOf: string,
  ): Promise<boolean>;
  /** Journalise une lecture et, si elle a réussi, ses faits ; renvoie l'identifiant de lecture. */
  record(pull: PullRecord, facts: readonly M8Fact[], pulledDay: string): Promise<string>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: unknown): string | null =>
  typeof v === 'string' && UUID.test(v) ? v : null;
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Stockage PostgreSQL. */
export class PrismaPullStore implements PullStore {
  constructor(private readonly db: PrismaClient) {}

  async hasSucceeded(
    sourceModule: string,
    endpoint: string,
    paramsHash: string,
    asOf: string,
  ): Promise<boolean> {
    const n = await this.db.m8AggregatePull.count({
      where: { sourceModule, endpoint, paramsHash, asOf: new Date(asOf), status: 'succeeded' },
    });
    return n > 0;
  }

  async record(pull: PullRecord, facts: readonly M8Fact[], pulledDay: string): Promise<string> {
    return this.db.$transaction(async (tx) => {
      const row = await tx.m8AggregatePull.create({
        data: {
          sourceModule: pull.sourceModule,
          endpoint: pull.endpoint,
          paramsHash: pull.paramsHash,
          asOf: new Date(pull.asOf),
          status: pull.status,
          rowCount: pull.rowCount,
          payloadSha256: pull.payloadSha256,
          errorCode: pull.errorCode,
        },
      });
      const CHUNK = 1000;
      for (let i = 0; i < facts.length; i += CHUNK) {
        await tx.m8FactDaily.createMany({
          data: facts.slice(i, i + CHUNK).map((f) => ({
            factKind: f.kind,
            day: new Date(`${f.at}T00:00:00Z`),
            untilDay: f.until ? new Date(`${f.until}T00:00:00Z`) : null,
            productId: uuidOrNull(f.dims['productId']),
            productPresentationId: uuidOrNull(f.dims['presentationId']),
            substanceId: uuidOrNull(f.dims['substanceId']),
            partnerId: uuidOrNull(f.dims['partnerId']),
            rsdSchedule: strOrNull(f.dims['rsdSchedule']),
            protocolKind: strOrNull(f.dims['protocolKind']),
            protocolRef: strOrNull(f.dims['protocolRef']),
            ruleCode: strOrNull(f.dims['ruleCode']),
            dimensionKey: f.dims as Prisma.InputJsonValue,
            valueNum: f.count,
            valueDen: f.sum ?? null,
            pullId: row.id,
            pulledDay: new Date(`${pulledDay}T00:00:00Z`),
            asOf: new Date(pull.asOf),
          })),
        });
      }
      return row.id;
    });
  }
}
