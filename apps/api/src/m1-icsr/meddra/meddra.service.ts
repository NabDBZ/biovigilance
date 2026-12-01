/**
 * Service MedDRA de M1 (lot M1-13 ; REQ-M1-020, REQ-M1-021, REQ-M1-043) : chargement versionné des
 * fichiers ASCII MSSO (EN, FR) téléversés (ZIP), sommes de contrôle et comptes par niveau,
 * recherche LLT → PT → SOC primaire en français et en anglais, hiérarchie multiaxiale, et codage
 * d'un terme qui **enregistre la version** MedDRA sur chaque codage.
 *
 * Licence (P-04, QO-54) : aucun fichier MedDRA réel n'est dans le dépôt. Le développement et les
 * tests utilisent le jeu fictif `fixtures/synthetic-not-meddra` (« SYNTHETIC — NOT MedDRA »,
 * codes 19999xxx hors plage réelle). Les fichiers réels sont téléversés par `admin_system` une fois
 * l'abonnement MSSO de Biomed confirmé.
 *
 * Un chargement n'active pas la version : l'ancienne reste active jusqu'à l'activation signée par
 * `pv_head` (lot M1-14, `upversion/`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type {
  IsoDate,
  JsonValue,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import { audit, fail, m1Ref, nowIso, write, type M1Platform } from '../common/platform.js';
import type { CodedTerm } from '../store/model.js';
import { buildVersionData, parseLanguageSet, verifyChecksums } from './distribution.js';
import type {
  MeddraHierarchyPath,
  MeddraLanguage,
  MeddraLoadReport,
  MeddraSearchHit,
  MeddraVersionData,
  MeddraVersionRecord,
} from './model.js';
import { nameIn, type MeddraStore } from './store.js';
import { readZip } from './zip.js';

/** Fichier téléversé (par `POST /api/v1/m0/files`) lu par M1. */
export interface MeddraUploadedFile {
  name: string;
  bytes: Uint8Array;
}

/** Lecture des fichiers téléversés (stockage M0 en production ; mémoire en test). */
export interface MeddraFileSource {
  read(ctx: RequestContext, fileId: UUID): Promise<MeddraUploadedFile>;
}

/** Source de fichiers en mémoire (tests). */
export class InMemoryMeddraFileSource implements MeddraFileSource {
  private readonly files = new Map<string, MeddraUploadedFile>();
  put(fileId: UUID, file: MeddraUploadedFile): void {
    this.files.set(fileId, file);
  }
  async read(_ctx: RequestContext, fileId: UUID): Promise<MeddraUploadedFile> {
    return this.files.get(fileId) ?? fail('NOT_FOUND', 'meddra_file_not_found', { fileId });
  }
}

/** Entrée de `POST /meddra/versions` (forme de `meddraVersionLoadBodySchema`). */
export interface MeddraLoadInput {
  version: string;
  releasedAt: IsoDate;
  /** Une archive ZIP par langue, dans l'ordre de `languages`. */
  fileIds: UUID[];
  languages: MeddraLanguage[];
  /** Sommes SHA-256 attendues, clé `<langue>/<fichier>` (facultatif). */
  expectedSha256?: Record<string, string>;
}

/** Abonné au chargement (lot M1-14 : échéance `M1_MEDDRA_UPVERSION`). */
export interface MeddraLoadListener {
  onVersionLoaded(tctx: TxRequestContext, rec: MeddraVersionRecord): Promise<void>;
}

/** Vue d'une version (forme de `meddraVersionViewSchema`). */
export interface MeddraVersionView {
  version: string;
  languages: MeddraLanguage[];
  releasedAt: IsoDate;
  loadedAt: string;
  filesSha256: string[];
  active: boolean;
  activatedSignatureId?: UUID;
}

/** Terme codé avec son état « courant » (avertissement à l'écran si non courant). */
export interface MeddraCoding extends CodedTerm {
  ptCode: number;
  primarySocCode: number;
  current: boolean;
}

/** Identifiant d'entité d'une version MedDRA (clé naturelle → UUID stable, pour l'audit). */
export function meddraVersionEntityId(version: string): UUID {
  const h = createHash('sha256').update(`biovigil:m1:meddra_version:${version}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}` as UUID;
}

/** Référence d'audit d'une version MedDRA. */
export const meddraVersionRef = (version: string) =>
  m1Ref('meddra_version', meddraVersionEntityId(version));

/** Vue publique d'une version. */
export function meddraVersionView(r: MeddraVersionRecord): MeddraVersionView {
  return {
    version: r.version,
    languages: r.languages,
    releasedAt: r.releasedAt,
    loadedAt: r.loadedAt,
    filesSha256: r.filesSha256.map((f) => f.sha256),
    active: r.active,
    ...(r.activatedSignatureId ? { activatedSignatureId: r.activatedSignatureId } : {}),
  };
}

const VERSION_RE = /^\d{1,2}\.\d$/;

/** Service MedDRA. */
export class MeddraService {
  private readonly listeners: MeddraLoadListener[] = [];

  constructor(
    private readonly p: M1Platform,
    private readonly store: MeddraStore,
    private readonly files: MeddraFileSource,
  ) {}

  /** Abonne un écouteur de chargement (lot M1-14). */
  addLoadListener(l: MeddraLoadListener): void {
    this.listeners.push(l);
  }

  /** `POST /meddra/versions` (admin_system) : charge une version depuis les ZIP téléversés. */
  async loadVersion(
    ctx: RequestContext,
    input: MeddraLoadInput,
  ): Promise<{ version: MeddraVersionView; report: MeddraLoadReport }> {
    await this.p.authz.assert(ctx, 'm1.meddra.load');
    if (input.fileIds.length !== input.languages.length) {
      fail('VALIDATION', 'meddra_files_languages_mismatch', {
        files: input.fileIds.length,
        languages: input.languages.length,
      });
    }
    const byLanguage = new Map<MeddraLanguage, ReadonlyMap<string, Uint8Array>>();
    for (let i = 0; i < input.fileIds.length; i++) {
      const lang = input.languages[i] as MeddraLanguage;
      const file = await this.files.read(ctx, input.fileIds[i] as UUID);
      byLanguage.set(lang, readZip(file.bytes));
    }
    return this.loadFromFiles(ctx, { ...input, files: byLanguage });
  }

  /** Charge une version depuis des fichiers déjà extraits (travailleur, tests). */
  async loadFromFiles(
    ctx: RequestContext,
    input: Omit<MeddraLoadInput, 'fileIds' | 'languages'> & {
      files: ReadonlyMap<MeddraLanguage, ReadonlyMap<string, Uint8Array>>;
    },
  ): Promise<{ version: MeddraVersionView; report: MeddraLoadReport }> {
    if (!VERSION_RE.test(input.version)) fail('VALIDATION', 'meddra_version_format');
    const enFiles = input.files.get('en') ?? fail('VALIDATION', 'meddra_english_required');
    const frFiles = input.files.get('fr');
    const en = parseLanguageSet('en', enFiles, input.version);
    const fr = frFiles ? parseLanguageSet('fr', frFiles, input.version) : undefined;
    const { data, report } = buildVersionData(input.version, en, fr);
    verifyChecksums(report.files, input.expectedSha256);
    return write(this.p, ctx, 'm1.meddra.load', undefined, async (tctx) => {
      if (await this.store.getVersion(input.version)) {
        fail('CONFLICT', 'meddra_version_exists', { version: input.version });
      }
      const rec: MeddraVersionRecord = {
        version: input.version,
        languages: report.languages,
        releasedAt: input.releasedAt,
        loadedAt: nowIso(this.p.clock),
        filesSha256: report.files,
        active: false,
      };
      await this.store.insertVersion(tctx, rec, data);
      await audit(this.p, tctx, {
        action: 'create',
        entity: meddraVersionRef(rec.version),
        after: meddraVersionView(rec) as unknown as JsonValue,
        metadata: {
          version: rec.version,
          counts: report.counts as unknown as JsonValue,
          files: report.files.map((f) => `${f.language}/${f.file}:${f.sha256}`),
          warnings: report.warnings,
        },
      });
      for (const l of this.listeners) await l.onVersionLoaded(tctx, rec);
      return { version: meddraVersionView(rec), report };
    });
  }

  /** Versions chargées (écran des paramètres M1). */
  async listVersions(ctx: RequestContext): Promise<MeddraVersionView[]> {
    await this.p.authz.assert(ctx, 'm1.meddra.read');
    return (await this.store.listVersions()).map(meddraVersionView);
  }

  /** Version active (lève `INVALID_STATE` si aucune n'est activée). */
  async activeVersion(): Promise<string> {
    return (
      (await this.store.activeVersion())?.version ??
      fail('INVALID_STATE', 'meddra_no_active_version')
    );
  }

  /** `GET /meddra/search` : LLT → PT → SOC primaire (version active par défaut). */
  async search(
    ctx: RequestContext,
    query: { q: string; lang?: MeddraLanguage; version?: string; limit?: number },
  ): Promise<MeddraSearchHit[]> {
    await this.p.authz.assert(ctx, 'm1.meddra.read');
    const version = query.version ?? (await this.activeVersion());
    if (!(await this.store.getVersion(version))) {
      fail('NOT_FOUND', 'meddra_version_not_found', { version });
    }
    return this.store.searchLlts(version, query.q, query.lang ?? 'en', query.limit ?? 20);
  }

  /** Hiérarchie multiaxiale d'un LLT (chemin primaire en premier). */
  async hierarchy(
    ctx: RequestContext,
    lltCode: number,
    opts: { version?: string; lang?: MeddraLanguage } = {},
  ): Promise<{ coding: MeddraCoding; paths: MeddraHierarchyPath[] }> {
    await this.p.authz.assert(ctx, 'm1.meddra.read');
    const lang = opts.lang ?? 'en';
    const coding = await this.resolve(lltCode, opts.version);
    const rows = await this.store.hierarchyOf(coding.meddraVersion, coding.ptCode);
    const name = async (level: 'hlt' | 'hlgt' | 'soc', code: number) => {
      const t = await this.store.getTermName(coding.meddraVersion, level, code);
      return { code, name: t ? nameIn(t, lang) : String(code) };
    };
    const paths: MeddraHierarchyPath[] = [];
    for (const r of rows.sort((a, b) => Number(b.primary) - Number(a.primary))) {
      paths.push({
        primary: r.primary,
        hlt: await name('hlt', r.hltCode),
        hlgt: await name('hlgt', r.hlgtCode),
        soc: await name('soc', r.socCode),
      });
    }
    return { coding, paths };
  }

  /** LLT → PT → SOC primaire dans une version (défaut : active), sans contrôle d'état courant. */
  async resolve(lltCode: number, version?: string): Promise<MeddraCoding> {
    const v = version ?? (await this.activeVersion());
    const [llt] = await this.store.getLlts(v, [lltCode]);
    if (!llt) fail('VALIDATION', 'meddra_llt_unknown', { lltCode, version: v });
    const pt =
      (await this.store.getPt(v, llt.ptCode)) ??
      fail('VALIDATION', 'meddra_pt_unknown', { ptCode: llt.ptCode, version: v });
    return {
      meddraVersion: v,
      lltCode,
      ptCode: pt.code,
      primarySocCode: pt.primarySoc,
      current: llt.current,
    };
  }

  /**
   * Code un terme : LLT de la version **active** (REQ-M1-020 : version courante exclusivement),
   * PT et SOC primaire dérivés, version enregistrée sur le codage. Un LLT non courant est refusé
   * pour un nouveau codage (`allowNonCurrent` seulement pour reprendre un codage existant).
   */
  async code(lltCode: number, opts: { allowNonCurrent?: boolean } = {}): Promise<MeddraCoding> {
    const coding = await this.resolve(lltCode);
    if (!coding.current && !opts.allowNonCurrent) {
      fail('VALIDATION', 'meddra_llt_not_current', { lltCode, version: coding.meddraVersion });
    }
    return coding;
  }

  /** Contenu complet d'une version (rapport d'impact du lot M1-14). */
  async lltsOf(version: string, codes: readonly number[]) {
    return this.store.getLlts(version, codes);
  }

  /** Accès au dépôt (lot M1-14). */
  get repository(): MeddraStore {
    return this.store;
  }
}

/** Contenu d'une version (réexport de type pour les simulateurs). */
export type { MeddraVersionData };
