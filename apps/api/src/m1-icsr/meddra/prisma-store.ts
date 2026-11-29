/**
 * Dépôt PostgreSQL de MedDRA (`meddra_version`, `meddra_llt`, `meddra_pt`, `meddra_hierarchy`,
 * `meddra_term_name`). Les versions chargées sont immuables : la lecture (recherche, hiérarchie)
 * passe par un index en mémoire construit une fois par version depuis la base (même tri et même
 * pertinence que le dépôt en mémoire, recherche < 300 ms sur 90 000 LLT). Une seule version active
 * (déclencheur de la base).
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import type { IsoInstant, TxRequestContext, UUID } from '@biovigil/contracts';
import { fail } from '../common/platform.js';
import { m1TxScope } from '../store/prisma-repository.js';
import type {
  MeddraFileChecksum,
  MeddraLanguage,
  MeddraNamedLevel,
  MeddraVersionData,
  MeddraVersionRecord,
} from './model.js';
import { InMemoryMeddraStore, type MeddraStore } from './store.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;
const isTx = (tx: unknown): tx is Tx =>
  Boolean(tx && typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function');
const CHUNK = 5_000;

/** Dépôt MedDRA sur PostgreSQL. */
export class PrismaMeddraStore implements MeddraStore {
  /** Index de lecture par version (contenu immuable). */
  private readonly cache = new Map<string, Promise<InMemoryMeddraStore>>();

  constructor(private readonly prisma: PrismaClient) {}

  private get r(): Db {
    return m1TxScope.getStore() ?? this.prisma;
  }
  private w(tctx: TxRequestContext): Db {
    return isTx(tctx.tx) ? tctx.tx : (m1TxScope.getStore() ?? this.prisma);
  }

  private of(v: Prisma.MeddraVersionGetPayload<object>): MeddraVersionRecord {
    const rec: MeddraVersionRecord = {
      version: v.version,
      languages: v.languages as MeddraLanguage[],
      releasedAt: v.releasedAt.toISOString().slice(0, 10) as MeddraVersionRecord['releasedAt'],
      loadedAt: v.loadedAt.toISOString() as IsoInstant,
      filesSha256: v.filesSha256 as unknown as MeddraFileChecksum[],
      active: v.active,
    };
    if (v.activatedSignatureId) rec.activatedSignatureId = v.activatedSignatureId as UUID;
    return rec;
  }

  async getVersion(version: string) {
    const v = await this.r.meddraVersion.findUnique({ where: { version } });
    return v ? this.of(v) : undefined;
  }
  async listVersions() {
    const rows = await this.r.meddraVersion.findMany();
    return rows
      .map((v) => this.of(v))
      .sort((a, b) => a.version.localeCompare(b.version, 'en', { numeric: true }));
  }
  async activeVersion() {
    const v = await this.r.meddraVersion.findFirst({ where: { active: true } });
    return v ? this.of(v) : undefined;
  }

  async insertVersion(tctx: TxRequestContext, rec: MeddraVersionRecord, data: MeddraVersionData) {
    if (rec.active) fail('VALIDATION', 'meddra_activation_requires_signature');
    const db = this.w(tctx);
    if (await db.meddraVersion.findUnique({ where: { version: rec.version } })) {
      fail('CONFLICT', 'meddra_version_exists', { version: rec.version });
    }
    await db.meddraVersion.create({
      data: {
        version: rec.version,
        languages: rec.languages,
        releasedAt: new Date(`${rec.releasedAt}T00:00:00Z`),
        loadedAt: new Date(rec.loadedAt),
        filesSha256: rec.filesSha256 as unknown as Prisma.InputJsonValue,
        active: false,
      },
    });
    const version = rec.version;
    const chunks = <T>(xs: readonly T[]) =>
      Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) =>
        xs.slice(i * CHUNK, (i + 1) * CHUNK),
      );
    for (const c of chunks(data.pts)) {
      await db.meddraPt.createMany({
        data: c.map((p) => ({
          version,
          code: p.code,
          nameEn: p.nameEn,
          nameFr: p.nameFr ?? null,
          primarySoc: p.primarySoc,
        })),
      });
    }
    for (const c of chunks(data.llts)) {
      await db.meddraLlt.createMany({
        data: c.map((l) => ({
          version,
          code: l.code,
          nameEn: l.nameEn,
          nameFr: l.nameFr ?? null,
          ptCode: l.ptCode,
          current: l.current,
        })),
      });
    }
    for (const c of chunks(data.hierarchy)) {
      await db.meddraHierarchy.createMany({ data: c.map((h) => ({ version, ...h })) });
    }
    for (const c of chunks(data.termNames)) {
      await db.meddraTermName.createMany({
        data: c.map((t) => ({
          version,
          level: t.level,
          code: t.code,
          nameEn: t.nameEn,
          nameFr: t.nameFr ?? null,
        })),
      });
    }
  }

  async activate(tctx: TxRequestContext, version: string, signatureId: UUID, _at: IsoInstant) {
    const db = this.w(tctx);
    const target = await db.meddraVersion.findUnique({ where: { version } });
    if (!target) fail('NOT_FOUND', 'meddra_version_not_found', { version });
    await db.meddraVersion.updateMany({
      where: { active: true, NOT: { version } },
      data: { active: false },
    });
    const v = await db.meddraVersion.update({
      where: { version },
      data: { active: true, activatedSignatureId: signatureId },
    });
    return this.of(v);
  }

  /** Index de lecture d'une version (construit depuis la base une seule fois). */
  private index(version: string): Promise<InMemoryMeddraStore> {
    let p = this.cache.get(version);
    if (!p) {
      p = this.build(version);
      this.cache.set(version, p);
      p.catch(() => this.cache.delete(version));
    }
    return p;
  }

  private async build(version: string): Promise<InMemoryMeddraStore> {
    const db = this.prisma;
    const v = await db.meddraVersion.findUnique({ where: { version } });
    if (!v) fail('NOT_FOUND', 'meddra_version_not_found', { version });
    const [llts, pts, hierarchy, names] = await Promise.all([
      db.meddraLlt.findMany({ where: { version } }),
      db.meddraPt.findMany({ where: { version } }),
      db.meddraHierarchy.findMany({ where: { version } }),
      db.meddraTermName.findMany({ where: { version } }),
    ]);
    const data: MeddraVersionData = {
      llts: llts.map((l) => ({
        code: l.code,
        nameEn: l.nameEn,
        ...(l.nameFr ? { nameFr: l.nameFr } : {}),
        ptCode: l.ptCode,
        current: l.current,
      })),
      pts: pts.map((p) => ({
        code: p.code,
        nameEn: p.nameEn,
        ...(p.nameFr ? { nameFr: p.nameFr } : {}),
        primarySoc: p.primarySoc,
      })),
      hierarchy: hierarchy.map((h) => ({
        ptCode: h.ptCode,
        hltCode: h.hltCode,
        hlgtCode: h.hlgtCode,
        socCode: h.socCode,
        primary: h.primary,
      })),
      termNames: names.map((t) => ({
        level: t.level as MeddraNamedLevel,
        code: t.code,
        nameEn: t.nameEn,
        ...(t.nameFr ? { nameFr: t.nameFr } : {}),
      })),
    };
    const mem = new InMemoryMeddraStore();
    await mem.insertVersion({} as TxRequestContext, { ...this.of(v), active: false }, data);
    return mem;
  }

  async getLlts(version: string, codes: readonly number[]) {
    return (await this.index(version)).getLlts(version, codes);
  }
  async listLlts(version: string) {
    return (await this.index(version)).listLlts(version);
  }
  async getPt(version: string, code: number) {
    return (await this.index(version)).getPt(version, code);
  }
  async getTermName(version: string, level: MeddraNamedLevel, code: number) {
    return (await this.index(version)).getTermName(version, level, code);
  }
  async hierarchyOf(version: string, ptCode: number) {
    return (await this.index(version)).hierarchyOf(version, ptCode);
  }
  async searchLlts(version: string, query: string, language: MeddraLanguage, limit: number) {
    return (await this.index(version)).searchLlts(version, query, language, limit);
  }
}
