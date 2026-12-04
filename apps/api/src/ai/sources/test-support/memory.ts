/**
 * Doublures des tests du service des sources IA : dépôt en mémoire (ajout seulement, unicité
 * (type, sha256) comme la base) et plateforme factice (audit, transactions, flag, autorisation).
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import {
  BiovigilError,
  type AuditRecordInput,
  type RequestContext,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { AiSourcesPlatform } from '../ingestion.service.js';
import type {
  AiSourceStore,
  SourceDocumentRow,
  SourcePageRow,
  SourcePassageRow,
  SourceRecordInput,
} from '../store.js';

/** Dépôt en mémoire. */
export class MemoryAiSourceStore implements AiSourceStore {
  docs: SourceDocumentRow[] = [];
  pages = new Map<string, SourcePageRow[]>();
  passages: SourcePassageRow[] = [];

  async findByHash(type: string, sha256: string) {
    return this.docs.find((d) => d.type === type && d.sha256 === sha256) ?? null;
  }

  async countPassages(documentId: string) {
    return this.passages.filter((p) => p.documentId === documentId).length;
  }

  async create(input: SourceRecordInput, _tx: TxClient) {
    if (this.docs.some((d) => d.type === input.type && d.sha256 === input.sha256)) {
      throw Object.assign(new Error('unique'), { code: 'P2002' });
    }
    const { pages, passages, createdBy: _createdBy, ...doc } = input;
    const row: SourceDocumentRow = {
      ...doc,
      id: randomUUID(),
      pageCount: pages.length,
      createdAt: new Date(),
    };
    this.docs.push(row);
    this.pages.set(row.id, pages);
    for (const p of passages) this.passages.push({ ...p, id: randomUUID(), documentId: row.id });
    return row;
  }

  async getDocument(id: string) {
    return this.docs.find((d) => d.id === id) ?? null;
  }

  async listPassages(documentId: string, afterOrdinal: number, limit: number) {
    return this.passages
      .filter((p) => p.documentId === documentId && p.ordinal > afterOrdinal)
      .sort((a, b) => a.ordinal - b.ordinal)
      .slice(0, limit);
  }

  async getPassage(id: string) {
    return this.passages.find((p) => p.id === id) ?? null;
  }

  async getPages(documentId: string, from: number, to: number) {
    return (this.pages.get(documentId) ?? []).filter(
      (p) => p.pageNumber >= from && p.pageNumber <= to,
    );
  }
}

/** Plateforme factice : journal d'audit en mémoire, flag et permissions configurables. */
export function fakePlatform(opts: { enabled?: boolean; permissions?: string[] } = {}) {
  const audits: AuditRecordInput[] = [];
  const state = { enabled: opts.enabled ?? true, flagReads: [] as string[] };
  const platform: AiSourcesPlatform = {
    clock: { now: () => new Date('2026-12-04T15:00:00Z') },
    transactions: {
      run: (ctx, fn) => fn({ ...ctx, tx: {} as TxClient } as TxRequestContext),
    },
    audit: {
      record: async (ctx, input) => {
        if (!ctx.tx) throw new Error('audit hors transaction');
        audits.push(input);
        return { id: randomUUID() as UUID, seq: BigInt(audits.length), hash: 'h', at: 'now' };
      },
    } as AiSourcesPlatform['audit'],
    authz: {
      assert: async (ctx, permission) => {
        if (!ctx.actor.permissions?.has(permission)) {
          throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission });
        }
      },
    },
    settings: {
      flag: async (key) => {
        state.flagReads.push(key);
        return state.enabled;
      },
    },
  };
  return { platform, audits, state };
}

/** Contexte d'un compte de service synthétique. */
export function serviceCtx(permissions: string[]): RequestContext {
  return {
    actor: {
      kind: 'service',
      id: '019acb00-0000-7000-9000-0000000a1300' as UUID,
      roles: ['svc_ai_sources'],
      permissions: new Set(permissions),
    },
    locale: 'fr',
    correlationId: 'test:ai-sources',
  } as RequestContext;
}
