/**
 * Dépôt MedDRA de M1 (port) et implémentation en mémoire (lot M1-13). Mêmes invariants que les
 * tables `meddra_*` (migration du lot M1-04) : contenu d'une version immuable une fois chargé,
 * aucune suppression, **une seule version active** ; les écritures d'une transaction annulée sont
 * défaites (crochet `onRollback`).
 *
 * La recherche plein texte est insensible à la casse et aux accents ; chaque mot de la requête doit
 * figurer dans le libellé du LLT (ou la requête est un code à 8 chiffres). Classement : libellé
 * identique, puis commençant par la requête, puis LLT courants, puis libellé le plus court.
 *
 * @packageDocumentation
 */
import type { TxClient, TxRequestContext, UUID, IsoInstant } from '@biovigil/contracts';
import { fail } from '../common/platform.js';
import type {
  MeddraHierarchyRow,
  MeddraLanguage,
  MeddraLltRow,
  MeddraNamedLevel,
  MeddraPtRow,
  MeddraSearchHit,
  MeddraTermNameRow,
  MeddraVersionData,
  MeddraVersionRecord,
} from './model.js';

/** Port du dépôt MedDRA. */
export interface MeddraStore {
  getVersion(version: string): Promise<MeddraVersionRecord | undefined>;
  listVersions(): Promise<MeddraVersionRecord[]>;
  activeVersion(): Promise<MeddraVersionRecord | undefined>;
  /** Insère une version et tout son contenu (refus si elle existe déjà). */
  insertVersion(
    tctx: TxRequestContext,
    rec: MeddraVersionRecord,
    data: MeddraVersionData,
  ): Promise<void>;
  /** Active `version` et désactive la précédente, dans la transaction. */
  activate(
    tctx: TxRequestContext,
    version: string,
    signatureId: UUID,
    at: IsoInstant,
  ): Promise<MeddraVersionRecord>;
  getLlts(version: string, codes: readonly number[]): Promise<MeddraLltRow[]>;
  /** Tous les LLT d'une version (rapport d'impact du changement de version). */
  listLlts(version: string): Promise<MeddraLltRow[]>;
  getPt(version: string, code: number): Promise<MeddraPtRow | undefined>;
  getTermName(
    version: string,
    level: MeddraNamedLevel,
    code: number,
  ): Promise<MeddraTermNameRow | undefined>;
  hierarchyOf(version: string, ptCode: number): Promise<MeddraHierarchyRow[]>;
  searchLlts(
    version: string,
    query: string,
    language: MeddraLanguage,
    limit: number,
  ): Promise<MeddraSearchHit[]>;
}

/** Forme normalisée d'un texte (minuscules, sans accents, espaces simples). */
export function normalizeTerm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Libellé dans la langue demandée ; l'anglais sert de repli si le français manque (QO-54). */
export const nameIn = (row: { nameEn: string; nameFr?: string }, lang: MeddraLanguage) =>
  lang === 'fr' ? (row.nameFr ?? row.nameEn) : row.nameEn;

/** Score de pertinence (plus petit = meilleur) ; `undefined` si le terme ne correspond pas. */
export function matchScore(normName: string, normQuery: string, tokens: readonly string[]) {
  if (!tokens.every((t) => normName.includes(t))) return undefined;
  if (normName === normQuery) return 0;
  if (normName.startsWith(normQuery)) return 1;
  if (normName.split(' ').some((w) => w.startsWith(tokens[0] ?? ''))) return 2;
  return 3;
}

interface IndexedVersion {
  data: MeddraVersionData;
  llt: Map<number, MeddraLltRow>;
  pt: Map<number, MeddraPtRow>;
  names: Map<string, MeddraTermNameRow>;
  paths: Map<number, MeddraHierarchyRow[]>;
  search: { llt: MeddraLltRow; en: string; fr: string }[];
}

function index(data: MeddraVersionData): IndexedVersion {
  const paths = new Map<number, MeddraHierarchyRow[]>();
  for (const h of data.hierarchy) {
    const l = paths.get(h.ptCode);
    if (l) l.push(h);
    else paths.set(h.ptCode, [h]);
  }
  return {
    data,
    llt: new Map(data.llts.map((l) => [l.code, l])),
    pt: new Map(data.pts.map((p) => [p.code, p])),
    names: new Map(data.termNames.map((t) => [`${t.level}:${t.code}`, t])),
    paths,
    search: data.llts.map((llt) => ({
      llt,
      en: normalizeTerm(llt.nameEn),
      fr: normalizeTerm(llt.nameFr ?? llt.nameEn),
    })),
  };
}

const clone = <T>(v: T): T => structuredClone(v);

/** Dépôt MedDRA en mémoire (tests, simulateurs, cache de lecture). */
export class InMemoryMeddraStore implements MeddraStore {
  private readonly versions = new Map<string, MeddraVersionRecord>();
  private readonly content = new Map<string, IndexedVersion>();
  private readonly staged = new WeakSet<object>();
  private undo = new Map<object, (() => void)[]>();

  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  private stage(tctx: TxRequestContext, fn: () => void): void {
    if (!this.onRollback) return;
    const tx = tctx.tx as unknown as object;
    let list = this.undo.get(tx);
    if (!list) {
      list = [];
      this.undo.set(tx, list);
    }
    list.unshift(fn);
    if (!this.staged.has(tx)) {
      this.staged.add(tx);
      this.onRollback(tctx.tx, () => {
        for (const u of this.undo.get(tx) ?? []) u();
        this.undo.delete(tx);
      });
    }
  }

  async getVersion(version: string) {
    const v = this.versions.get(version);
    return v && clone(v);
  }
  async listVersions() {
    return [...this.versions.values()]
      .sort((a, b) => a.version.localeCompare(b.version, 'en', { numeric: true }))
      .map(clone);
  }
  async activeVersion() {
    const v = [...this.versions.values()].find((x) => x.active);
    return v && clone(v);
  }
  async insertVersion(tctx: TxRequestContext, rec: MeddraVersionRecord, data: MeddraVersionData) {
    if (this.versions.has(rec.version))
      fail('CONFLICT', 'meddra_version_exists', { version: rec.version });
    if (rec.active) fail('VALIDATION', 'meddra_activation_requires_signature');
    this.versions.set(rec.version, clone(rec));
    this.content.set(rec.version, index(clone(data)));
    this.stage(tctx, () => {
      this.versions.delete(rec.version);
      this.content.delete(rec.version);
    });
  }
  async activate(tctx: TxRequestContext, version: string, signatureId: UUID, at: IsoInstant) {
    const target = this.versions.get(version);
    if (!target) fail('NOT_FOUND', 'meddra_version_not_found', { version });
    const before = [...this.versions.values()].map(clone);
    for (const v of this.versions.values()) v.active = false;
    target.active = true;
    target.activatedSignatureId = signatureId;
    target.activatedAt = at;
    this.stage(tctx, () => {
      for (const b of before) this.versions.set(b.version, b);
    });
    return clone(target);
  }
  private idx(version: string): IndexedVersion {
    return this.content.get(version) ?? fail('NOT_FOUND', 'meddra_version_not_found', { version });
  }
  async getLlts(version: string, codes: readonly number[]) {
    const ix = this.idx(version);
    return codes.flatMap((c) => {
      const l = ix.llt.get(c);
      return l ? [clone(l)] : [];
    });
  }
  async listLlts(version: string) {
    return this.idx(version).data.llts.map(clone);
  }
  async getPt(version: string, code: number) {
    const p = this.idx(version).pt.get(code);
    return p && clone(p);
  }
  async getTermName(version: string, level: MeddraNamedLevel, code: number) {
    const t = this.idx(version).names.get(`${level}:${code}`);
    return t && clone(t);
  }
  async hierarchyOf(version: string, ptCode: number) {
    return (this.idx(version).paths.get(ptCode) ?? []).map(clone);
  }
  async searchLlts(version: string, query: string, language: MeddraLanguage, limit: number) {
    const ix = this.idx(version);
    const q = normalizeTerm(query);
    const tokens = q.split(' ').filter(Boolean);
    const scored: { s: number; llt: MeddraLltRow; name: string }[] = [];
    if (/^\d{8}$/.test(query.trim())) {
      const l = ix.llt.get(Number(query.trim()));
      if (l) scored.push({ s: 0, llt: l, name: nameIn(l, language) });
    } else if (tokens.length) {
      for (const e of ix.search) {
        const s = matchScore(language === 'fr' ? e.fr : e.en, q, tokens);
        if (s !== undefined) scored.push({ s, llt: e.llt, name: nameIn(e.llt, language) });
      }
    }
    scored.sort(
      (a, b) =>
        a.s - b.s ||
        Number(b.llt.current) - Number(a.llt.current) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name, language),
    );
    return scored.slice(0, limit).map(({ llt, name }) => {
      const pt = ix.pt.get(llt.ptCode) as MeddraPtRow;
      const soc = ix.names.get(`soc:${pt.primarySoc}`) as MeddraTermNameRow;
      return {
        version,
        lltCode: llt.code,
        lltName: name,
        current: llt.current,
        ptCode: pt.code,
        ptName: nameIn(pt, language),
        primarySocCode: pt.primarySoc,
        primarySocName: nameIn(soc, language),
      };
    });
  }
}
