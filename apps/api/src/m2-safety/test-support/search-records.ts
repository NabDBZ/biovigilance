/**
 * Trace des recherches en mémoire (`SearchRecordService`) et autorités étrangères amorcées pour
 * les tests de la veille (M2-15). Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import type {
  CreateSearchRecordInput,
  RequestContext,
  SearchRecordService,
  TxClient,
  UUID,
} from '@biovigil/contracts';
import { newId, nowIso } from '../common/platform.js';
import type { ForeignAuthorityRecord } from '../store/model.js';
import type { M2TestBed } from './setup.js';

/** `SearchRecordService` en mémoire (ajout seulement). */
export class InMemorySearchRecords implements SearchRecordService {
  readonly records: (CreateSearchRecordInput & { id: UUID })[] = [];

  async create(_ctx: RequestContext & { tx: TxClient }, input: CreateSearchRecordInput) {
    const id =
      `019ac400-0000-7000-8000-${(this.records.length + 1).toString(16).padStart(12, '0')}` as UUID;
    this.records.push({ ...input, id });
    return { id };
  }

  async list() {
    return {
      items: this.records.map((r) => ({
        id: r.id,
        source: r.source,
        query: r.query,
        runAt: r.runAt,
        resultsCount: r.resultsCount,
      })),
    };
  }
}

/** Amorce une autorité (comme `packages/db/seed/m2`). */
export async function seedAuthority(
  t: M2TestBed,
  code: string,
  opts: Partial<ForeignAuthorityRecord> = {},
): Promise<ForeignAuthorityRecord> {
  const rec: ForeignAuthorityRecord = {
    id: newId(t.clock),
    code,
    name: `SYNTH ${code}`,
    country: 'AU',
    partA: true,
    partB: true,
    partC: true,
    humanDrugs: true,
    method: 'manual_web_review',
    sourceUrls: [],
    checkEveryHours: 24,
    hcListVersion: '2026-10-01',
    active: true,
    inactiveJustification: null,
    updatedAt: nowIso(t.clock),
    deletedAt: null,
    deletedReason: null,
    ...opts,
  };
  await t.core.transactions.run(t.system(), (tctx) =>
    t.store.insert(tctx, 'foreignAuthority', rec),
  );
  return rec;
}
