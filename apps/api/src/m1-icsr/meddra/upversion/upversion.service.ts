/**
 * Changement de version MedDRA (lot M1-14 ; REQ-M1-020, QO-09) :
 * - au chargement d'une version plus récente que la version active, échéance interne
 *   `M1_MEDDRA_UPVERSION` (activation dans les 60 jours suivant la publication MSSO, rappel J-15
 *   à `pv_head` ; délai à confirmer avec le BGRPC, valeur prudente du registre) ;
 * - rapport d'impact : LLT des cas ouverts devenus non courants (ou absents) dans la nouvelle
 *   version, PT changés, RSI actives codées dans une autre version ;
 * - activation **signée** par `pv_head` (`@biovigil/esign`, signification `approved`, instantané
 *   de la version calculé ici) : la version précédente reste active jusque-là ; la bascule
 *   désactive l'ancienne dans la même transaction, marque l'échéance `met` (preuve : signature),
 *   audite et publie `icsr.meddra_version.activated` ;
 * - recodage d'une version brouillon d'un cas ouvert dans la version active (LLT encore courant :
 *   PT et SOC rederivés) ; les versions verrouillées conservent leur version MedDRA.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { icsrMeddraVersionActivated } from '@biovigil/contracts/m1';
import { signedTargetHash, toCanonicalValue } from '../../cases/snapshot.js';
import {
  audit,
  fail,
  m1Ref,
  nowIso,
  publish,
  write,
  type M1Platform,
} from '../../common/platform.js';
import type { CodedTerm } from '../../store/model.js';
import type { IcsrRepository } from '../../store/repository.js';
import {
  meddraVersionRef,
  meddraVersionView,
  type MeddraLoadListener,
  type MeddraService,
  type MeddraVersionView,
} from '../meddra.service.js';
import type { MeddraLltRow, MeddraVersionRecord } from '../model.js';
import {
  CLOSED_CASE_STATUSES,
  codedTermsOf,
  replaceCodedTerm,
  type MeddraUsageSource,
} from './usage.js';

/** Règle d'échéance du changement de version (registre 04 §2). */
export const MEDDRA_UPVERSION_RULE = 'M1_MEDDRA_UPVERSION';

/** Compare deux versions MedDRA (« 29.1 » < « 30.0 »). */
export function compareMeddraVersions(a: string, b: string): number {
  const [am = 0, an = 0] = a.split('.').map(Number);
  const [bm = 0, bn = 0] = b.split('.').map(Number);
  return am - bm || an - bn;
}

/** État d'un terme codé dans la version cible. */
export type MeddraImpactStatus = 'non_current' | 'absent' | 'pt_changed';

/** Ligne du rapport d'impact (sans PII : identifiants, chemins E2B et codes). */
export interface MeddraImpactItem {
  caseId: UUID;
  caseNumber: string;
  versionNo: number;
  locked: boolean;
  path: string;
  lltCode: number;
  fromVersion: string;
  status: MeddraImpactStatus;
  ptCodeBefore?: number;
  ptCodeAfter?: number;
}

/** Rapport d'impact d'une version cible. */
export interface MeddraImpactReport {
  version: string;
  previousVersion?: string;
  /** LLT courants dans la version précédente devenus non courants ou absents. */
  newlyNonCurrentLltCodes: number[];
  items: MeddraImpactItem[];
  rsi: { rsiId: UUID; productId: UUID; meddraVersion: string; missingPtCodes: number[] }[];
  /** Comptes de `meddraActivationResultSchema.impact`. */
  counts: { nonCurrentLltCount: number; affectedOpenCaseCount: number; affectedRsiCount: number };
}

/** Résultat d'une activation. */
export interface MeddraActivationResult {
  version: string;
  previousVersion?: string;
  impact: MeddraImpactReport['counts'];
  report: MeddraImpactReport;
  view: MeddraVersionView;
}

/** Résultat d'un recodage. */
export interface MeddraRecodeResult {
  caseId: UUID;
  versionNo: number;
  fromVersion: string;
  toVersion: string;
  recoded: string[];
  /** Termes à recoder manuellement (LLT non courant ou absent dans la version active). */
  manual: { path: string; lltCode: number; status: MeddraImpactStatus }[];
}

/** Service de changement de version MedDRA. */
export class MeddraUpversionService implements MeddraLoadListener {
  constructor(
    private readonly p: M1Platform,
    private readonly meddra: MeddraService,
    private readonly usage: MeddraUsageSource,
    private readonly repo: IcsrRepository,
  ) {
    meddra.addLoadListener(this);
  }

  private get store() {
    return this.meddra.repository;
  }

  /**
   * Abonné au chargement : une version plus récente que l'active ouvre l'échéance
   * `M1_MEDDRA_UPVERSION` (jour 0 = date de publication MSSO).
   */
  async onVersionLoaded(tctx: TxRequestContext, rec: MeddraVersionRecord): Promise<void> {
    const active = await this.store.activeVersion();
    if (active && compareMeddraVersions(rec.version, active.version) <= 0) return;
    await this.p.deadlines.schedule(tctx, {
      rule: MEDDRA_UPVERSION_RULE,
      entity: meddraVersionRef(rec.version),
      day0: rec.releasedAt,
      owner: { role: 'pv_head' },
      day0Evidence: { note: `meddra_release:${rec.version}` },
    });
  }

  private async requireVersion(version: string): Promise<MeddraVersionRecord> {
    return (
      (await this.store.getVersion(version)) ??
      fail('NOT_FOUND', 'meddra_version_not_found', { version })
    );
  }

  /** Rapport d'impact (aperçu avant activation, ou rapport joint à l'activation). */
  async impact(ctx: RequestContext, version: string): Promise<MeddraImpactReport> {
    await this.p.authz.assert(ctx, 'm1.meddra.read');
    return this.computeImpact(version);
  }

  private async computeImpact(version: string): Promise<MeddraImpactReport> {
    await this.requireVersion(version);
    const previous = (await this.store.activeVersion())?.version;
    const lltCache = new Map<string, MeddraLltRow | null>();
    const lltIn = async (v: string, code: number) => {
      const key = `${v}:${code}`;
      if (!lltCache.has(key)) lltCache.set(key, (await this.store.getLlts(v, [code]))[0] ?? null);
      return lltCache.get(key) ?? undefined;
    };
    const items: MeddraImpactItem[] = [];
    for (const c of await this.usage.openCaseCodings()) {
      for (const u of c.terms) {
        if (u.term.meddraVersion === version) continue;
        const status = await this.statusIn(version, u.term, lltIn);
        if (!status) continue;
        items.push({
          caseId: c.caseId,
          caseNumber: c.caseNumber,
          versionNo: c.versionNo,
          locked: c.locked,
          path: u.path,
          lltCode: u.term.lltCode,
          fromVersion: u.term.meddraVersion,
          status: status.status,
          ...(u.term.ptCode !== undefined ? { ptCodeBefore: u.term.ptCode } : {}),
          ...(status.ptAfter !== undefined ? { ptCodeAfter: status.ptAfter } : {}),
        });
      }
    }
    const newlyNonCurrent: number[] = [];
    if (previous && previous !== version) {
      const before = await this.allLlts(previous);
      const after = new Map((await this.allLlts(version)).map((l) => [l.code, l]));
      for (const l of before) {
        if (l.current && !after.get(l.code)?.current) newlyNonCurrent.push(l.code);
      }
    }
    const rsi: MeddraImpactReport['rsi'] = [];
    for (const r of await this.usage.activeRsis()) {
      if (r.meddraVersion === version) continue;
      const missing: number[] = [];
      for (const pt of r.ptCodes) if (!(await this.store.getPt(version, pt))) missing.push(pt);
      rsi.push({ ...r, missingPtCodes: missing.sort((a, b) => a - b) });
    }
    const blocking = items.filter((i) => i.status !== 'pt_changed');
    return {
      version,
      ...(previous && previous !== version ? { previousVersion: previous } : {}),
      newlyNonCurrentLltCodes: newlyNonCurrent.sort((a, b) => a - b),
      items,
      rsi,
      counts: {
        nonCurrentLltCount: new Set(blocking.map((i) => i.lltCode)).size,
        affectedOpenCaseCount: new Set(items.map((i) => i.caseId)).size,
        affectedRsiCount: rsi.length,
      },
    };
  }

  private allLlts(version: string): Promise<MeddraLltRow[]> {
    return this.store.listLlts(version);
  }

  private async statusIn(
    version: string,
    term: CodedTerm,
    lltIn: (v: string, code: number) => Promise<MeddraLltRow | undefined>,
  ): Promise<{ status: MeddraImpactStatus; ptAfter?: number } | undefined> {
    const llt = await lltIn(version, term.lltCode);
    if (!llt) return { status: 'absent' };
    if (!llt.current) return { status: 'non_current', ptAfter: llt.ptCode };
    if (term.ptCode !== undefined && llt.ptCode !== term.ptCode) {
      return { status: 'pt_changed', ptAfter: llt.ptCode };
    }
    return undefined;
  }

  private snapshotOf(target: MeddraVersionRecord, previous?: string): JsonValue {
    return toCanonicalValue({
      version: target.version,
      releasedAt: target.releasedAt,
      languages: target.languages,
      filesSha256: target.filesSha256.map((f) => `${f.language}/${f.file}:${f.sha256}`),
      previousVersion: previous ?? null,
    });
  }

  /** `POST /meddra/versions/{version}/sign-challenge` (pv_head). */
  async activationChallenge(ctx: RequestContext, version: string): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm1.meddra.activate');
    const target = await this.requireVersion(version);
    const previous = await this.assertActivable(target);
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: meddraVersionRef(version),
        snapshot: this.snapshotOf(target, previous),
      },
      meaning: 'approved',
    });
  }

  private async assertActivable(target: MeddraVersionRecord): Promise<string | undefined> {
    if (target.active)
      fail('INVALID_STATE', 'meddra_version_already_active', { version: target.version });
    const previous = (await this.store.activeVersion())?.version;
    if (previous && compareMeddraVersions(target.version, previous) < 0) {
      fail('INVALID_STATE', 'meddra_version_downgrade', {
        version: target.version,
        active: previous,
      });
    }
    return previous;
  }

  /** `POST /meddra/versions/{version}/activate` : activation signée par `pv_head`. */
  async activate(
    ctx: RequestContext,
    version: string,
    esign: EsignProof,
  ): Promise<MeddraActivationResult> {
    const entity = meddraVersionRef(version);
    return write(this.p, ctx, 'm1.meddra.activate', { entity }, async (tctx) => {
      const target = await this.requireVersion(version);
      const previous = await this.assertActivable(target);
      const sig = await this.p.esign.sign(tctx, esign);
      if (
        sig.meaning !== 'approved' ||
        sig.signedHash !== signedTargetHash(entity, this.snapshotOf(target, previous))
      ) {
        throw new BiovigilError('HASH_MISMATCH', 'm1.errors.meddra_version_changed', { version });
      }
      const report = await this.computeImpact(version);
      const now = nowIso(this.p.clock);
      const active = await this.store.activate(tctx, version, sig.id, now);
      // Échéances de bascule des versions ≤ cible : respectées par cette activation.
      for (const v of await this.store.listVersions()) {
        if (compareMeddraVersions(v.version, version) > 0) continue;
        for (const d of await this.p.deadlines.listForEntity(meddraVersionRef(v.version))) {
          if (d.rule !== MEDDRA_UPVERSION_RULE || d.status !== 'open') continue;
          await this.p.deadlines.markMet(tctx, d.id, {
            kind: 'document_signed',
            ref: `signature:${sig.id}`,
          });
        }
      }
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { active: false, activeVersion: previous ?? null },
        after: { active: true, activatedSignatureId: sig.id },
        reason: 'meddra_version_activated',
        metadata: {
          version,
          previousVersion: previous ?? null,
          counts: report.counts as unknown as JsonValue,
          nonCurrentLltCodes: [
            ...new Set(report.items.filter((i) => i.status !== 'pt_changed').map((i) => i.lltCode)),
          ],
          newlyNonCurrentLltCodes: report.newlyNonCurrentLltCodes,
        },
      });
      if (previous) {
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: meddraVersionRef(previous),
          before: { active: true },
          after: { active: false },
          reason: `meddra_superseded_by:${version}`,
        });
      }
      await publish(this.p, tctx, icsrMeddraVersionActivated, {
        version,
        ...(previous ? { previousVersion: previous } : {}),
      });
      return {
        version,
        ...(previous ? { previousVersion: previous } : {}),
        impact: report.counts,
        report,
        view: meddraVersionView(active),
      };
    });
  }

  /**
   * Recode la version brouillon courante d'un cas ouvert dans la version MedDRA active : chaque
   * LLT encore courant reçoit la nouvelle version (PT et SOC primaire rederivés) ; un LLT non
   * courant ou absent reste à recoder manuellement (signalé). La version de cas ne passe à la
   * nouvelle version MedDRA que si tous ses termes y sont codés. Audité.
   */
  async recodeOpenVersion(ctx: RequestContext, caseId: UUID): Promise<MeddraRecodeResult> {
    const caseRef = m1Ref('icsr_case', caseId);
    return write(this.p, ctx, 'm1.case.code', { entity: caseRef }, async (tctx) => {
      const target = await this.meddra.activeVersion();
      const c =
        (await this.repo.getCase(caseId)) ?? fail('NOT_FOUND', 'case_not_found', { caseId });
      if (CLOSED_CASE_STATUSES.includes(c.status) || !c.currentVersionId) {
        fail('INVALID_STATE', 'case_not_open', { caseId, status: c.status });
      }
      const v =
        (await this.repo.getVersionById(c.currentVersionId)) ??
        fail('NOT_FOUND', 'version_not_found', { caseId });
      if (v.lockedAt) fail('LOCKED', 'version_locked', { versionNo: v.versionNo });
      let sections = await this.repo.getSections(v.id);
      const recoded: string[] = [];
      const manual: MeddraRecodeResult['manual'] = [];
      for (const u of codedTermsOf(sections)) {
        if (u.term.meddraVersion === target) continue;
        const coding = await this.meddra.resolve(u.term.lltCode, target).catch(() => undefined);
        if (!coding) {
          manual.push({ path: u.path, lltCode: u.term.lltCode, status: 'absent' });
        } else if (!coding.current) {
          manual.push({ path: u.path, lltCode: u.term.lltCode, status: 'non_current' });
        } else {
          sections = replaceCodedTerm(sections, u.path, {
            meddraVersion: target,
            lltCode: coding.lltCode,
            ptCode: coding.ptCode,
            primarySocCode: coding.primarySocCode,
          });
          recoded.push(u.path);
        }
      }
      await this.repo.saveSections(tctx, v.id, sections);
      const toVersion = manual.length ? v.meddraVersion : target;
      if (toVersion !== v.meddraVersion) {
        await this.repo.updateVersion(tctx, { ...v, meddraVersion: toVersion });
      }
      await audit(this.p, tctx, {
        action: 'update',
        entity: m1Ref('icsr_case_version', v.id),
        before: { meddraVersion: v.meddraVersion },
        after: { meddraVersion: toVersion, recoded },
        reason: `meddra_upversion:${target}`,
        metadata: { caseId, versionNo: v.versionNo, manual: manual.map((m) => m.path) },
      });
      return {
        caseId,
        versionNo: v.versionNo,
        fromVersion: v.meddraVersion,
        toVersion,
        recoded,
        manual,
      };
    });
  }
}
