/**
 * Usages des termes MedDRA dans les cas ouverts et les RSI (lot M1-14) : source du rapport
 * d'impact d'un changement de version et du recodage des versions brouillon.
 *
 * Chaque terme codé d'une version de cas est repéré par un chemin E2B stable, sans PII :
 * `E.i:<seq>` (réaction), `G.k.7:<produit>.<n>` (indication), `D.7:<n>` (antécédent),
 * `D.8:<n>:indication|reaction` (médicament antérieur), `D.9:<n>` (cause de décès), `H.3:<n>`
 * (diagnostic de l'expéditeur).
 *
 * @packageDocumentation
 */
import type { CaseStatus } from '@biovigil/contracts/m1';
import type { UUID } from '@biovigil/contracts';
import type { CodedTerm, VersionSections } from '../../store/model.js';
import type { IcsrRepository } from '../../store/repository.js';

/** États d'un cas qui n'est plus « ouvert » (aucun recodage, aucun rapport). */
export const CLOSED_CASE_STATUSES: readonly CaseStatus[] = ['closed', 'nullified'];

/** Terme codé d'une version, avec son chemin. */
export interface CodedTermUsage {
  path: string;
  term: CodedTerm;
}

/** Version courante d'un cas ouvert et ses termes codés. */
export interface OpenCaseCoding {
  caseId: UUID;
  caseNumber: string;
  versionId: UUID;
  versionNo: number;
  /** Version MedDRA de codage de la version de cas. */
  meddraVersion: string;
  /** Version verrouillée : elle conserve sa version MedDRA (REQ-M1-020). */
  locked: boolean;
  terms: CodedTermUsage[];
}

/** RSI active et version MedDRA de ses PT. */
export interface RsiCoding {
  rsiId: UUID;
  productId: UUID;
  meddraVersion: string;
  ptCodes: number[];
}

/** Port : usages des termes MedDRA (dépôt de M1 en production, SQL à l'intégration). */
export interface MeddraUsageSource {
  openCaseCodings(): Promise<OpenCaseCoding[]>;
  activeRsis(): Promise<RsiCoding[]>;
}

/** Termes codés d'une version de cas (chemins stables). */
export function codedTermsOf(s: VersionSections): CodedTermUsage[] {
  const out: CodedTermUsage[] = [];
  for (const r of s.reactions) {
    out.push({
      path: `E.i:${r.seq}`,
      term: {
        meddraVersion: r.meddraVersion,
        lltCode: r.lltCode,
        ptCode: r.ptCode,
        primarySocCode: r.primarySocCode,
      },
    });
  }
  for (const p of s.products) {
    p.indications.forEach((i, n) => {
      if (i.term) out.push({ path: `G.k.7:${p.seq}.${n + 1}`, term: i.term });
    });
  }
  s.patient?.medicalHistory.forEach((h, n) => out.push({ path: `D.7:${n + 1}`, term: h.term }));
  s.patient?.pastDrugs.forEach((d, n) => {
    if (d.indication) out.push({ path: `D.8:${n + 1}:indication`, term: d.indication });
    if (d.reaction) out.push({ path: `D.8:${n + 1}:reaction`, term: d.reaction });
  });
  s.patient?.deathCauses.forEach((c, n) => out.push({ path: `D.9:${n + 1}`, term: c.term }));
  s.narrative?.senderDiagnosis.forEach((t, n) => out.push({ path: `H.3:${n + 1}`, term: t }));
  return out;
}

/**
 * Remplace le terme d'un chemin (recodage) ; renvoie de nouvelles sections. Le verbatim du
 * déclarant n'est jamais modifié (REQ-M1-021).
 */
export function replaceCodedTerm(s: VersionSections, path: string, t: CodedTerm): VersionSections {
  const out = structuredClone(s);
  const [kind, ref = '', sub] = path.split(':');
  const n = Number(ref.split('.').at(-1)) - 1;
  if (kind === 'E.i') {
    const r = out.reactions.find((x) => x.seq === Number(ref));
    if (r) {
      r.meddraVersion = t.meddraVersion;
      r.lltCode = t.lltCode;
      r.ptCode = t.ptCode ?? r.ptCode;
      r.primarySocCode = t.primarySocCode ?? r.primarySocCode;
    }
  } else if (kind === 'G.k.7') {
    const p = out.products.find((x) => x.seq === Number(ref.split('.')[0]));
    const i = p?.indications[n];
    if (i) i.term = t;
  } else if (kind === 'D.7' && out.patient?.medicalHistory[n]) {
    out.patient.medicalHistory[n].term = t;
  } else if (kind === 'D.8' && out.patient?.pastDrugs[n]) {
    if (sub === 'indication') out.patient.pastDrugs[n].indication = t;
    else out.patient.pastDrugs[n].reaction = t;
  } else if (kind === 'D.9' && out.patient?.deathCauses[n]) {
    out.patient.deathCauses[n].term = t;
  } else if (kind === 'H.3' && out.narrative?.senderDiagnosis[n]) {
    out.narrative.senderDiagnosis[n] = t;
  }
  return out;
}

/**
 * Source d'usages sur le dépôt de M1 : les identifiants des cas et des produits viennent d'un
 * énumérateur (requête SQL sur `icsr_case` et `icsr_reference_safety_info` à l'intégration ;
 * liste connue en test), le contenu du dépôt.
 */
export class RepositoryMeddraUsageSource implements MeddraUsageSource {
  constructor(
    private readonly repo: IcsrRepository,
    private readonly ids: () => Promise<{ caseIds: UUID[]; productIds: UUID[] }>,
  ) {}

  async openCaseCodings(): Promise<OpenCaseCoding[]> {
    const out: OpenCaseCoding[] = [];
    for (const caseId of (await this.ids()).caseIds) {
      const c = await this.repo.getCase(caseId);
      if (!c || CLOSED_CASE_STATUSES.includes(c.status) || !c.currentVersionId) continue;
      const v = await this.repo.getVersionById(c.currentVersionId);
      if (!v) continue;
      out.push({
        caseId,
        caseNumber: c.caseNumber,
        versionId: v.id,
        versionNo: v.versionNo,
        meddraVersion: v.meddraVersion,
        locked: Boolean(v.lockedAt),
        terms: codedTermsOf(await this.repo.getSections(v.id)),
      });
    }
    return out;
  }

  async activeRsis(): Promise<RsiCoding[]> {
    const out: RsiCoding[] = [];
    for (const productId of (await this.ids()).productIds) {
      for (const r of await this.repo.listRsi(productId)) {
        if (r.status !== 'active') continue;
        out.push({
          rsiId: r.id,
          productId,
          meddraVersion: r.meddraVersion,
          ptCodes: r.terms.map((t) => t.ptCode),
        });
      }
    }
    return out;
  }
}
