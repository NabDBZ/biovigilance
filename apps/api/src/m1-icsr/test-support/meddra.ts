/**
 * Banc d'essai MedDRA (lots M1-13 et M1-14) sur le banc de M1 : dépôt MedDRA en mémoire, source
 * de fichiers téléversés en mémoire, changement de version (usages suivis sur le dépôt de M1),
 * chargement et activation signée du jeu **SYNTHETIC — NOT MedDRA**.
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import {
  SYNTH_MEDDRA_CODES as C,
  syntheticMeddraZip,
  type SYNTHETIC_MEDDRA_VERSIONS,
} from '../meddra/fixtures/synthetic.js';
import { InMemoryMeddraFileSource, MeddraService } from '../meddra/meddra.service.js';
import { InMemoryMeddraStore } from '../meddra/store.js';
import { MeddraUpversionService } from '../meddra/upversion/upversion.service.js';
import { RepositoryMeddraUsageSource } from '../meddra/upversion/usage.js';
import { fullSections, SYNTH_PRODUCT_ID } from './cases.js';
import { createM1TestBed, type M1TestBed } from './setup.js';

type SyntheticVersion = (typeof SYNTHETIC_MEDDRA_VERSIONS)[number];

/** Banc d'essai MedDRA. */
export interface MeddraTestBed extends M1TestBed {
  meddraStore: InMemoryMeddraStore;
  meddraFiles: InMemoryMeddraFileSource;
  meddra: MeddraService;
  upversion: MeddraUpversionService;
  /** Cas et produits suivis par la source d'usages (rapport d'impact). */
  tracked: { caseIds: UUID[]; productIds: UUID[] };
  /** Téléverse les ZIP EN et FR synthétiques d'une version ; renvoie leurs identifiants. */
  uploadSynthetic(version: SyntheticVersion): UUID[];
  /** Téléverse et charge une version synthétique (admin_system). */
  loadSynthetic(version: SyntheticVersion): ReturnType<MeddraService['loadVersion']>;
  /** Active une version (défi, jeton OIDC frais avec MFA, signature `approved` par pv_head). */
  activateSigned(version: string): ReturnType<MeddraUpversionService['activate']>;
}

let fileSeq = 0;

/** Date de publication fictive d'une version synthétique. */
export const SYNTH_RELEASE_DATES: Record<SyntheticVersion, string> = {
  '29.1': '2026-09-01',
  '30.0': '2027-03-01',
};

/** Crée le banc d'essai MedDRA. */
export function createMeddraTestBed(now?: string): MeddraTestBed {
  const t = createM1TestBed(now);
  const meddraStore = new InMemoryMeddraStore((tx, fn) => t.core.transactions.onRollback(tx, fn));
  const meddraFiles = new InMemoryMeddraFileSource();
  const meddra = new MeddraService(t.platform, meddraStore, meddraFiles);
  const tracked = { caseIds: [] as UUID[], productIds: [SYNTH_PRODUCT_ID] as UUID[] };
  const usage = new RepositoryMeddraUsageSource(t.repo, async () => tracked);
  const upversion = new MeddraUpversionService(t.platform, meddra, usage, t.repo);
  const uploadSynthetic: MeddraTestBed['uploadSynthetic'] = (version) =>
    (['en', 'fr'] as const).map((lang) => {
      const id =
        `019acb00-0000-7000-9000-${(0xd00000 + ++fileSeq).toString(16).padStart(12, '0')}` as UUID;
      meddraFiles.put(id, {
        name: `SYNTH_meddra_${version}_${lang}.zip`,
        bytes: syntheticMeddraZip(version, lang),
      });
      return id;
    });
  return {
    ...t,
    meddraStore,
    meddraFiles,
    meddra,
    upversion,
    tracked,
    uploadSynthetic,
    loadSynthetic: (version) =>
      meddra.loadVersion(t.as('admin_system'), {
        version,
        releasedAt: SYNTH_RELEASE_DATES[version],
        fileIds: uploadSynthetic(version),
        languages: ['en', 'fr'],
      }),
    activateSigned: async (version) => {
      const ctx = t.as('pv_head');
      const challenge = await upversion.activationChallenge(ctx, version);
      const idToken = t.biz.oidc.issueIdToken({
        sub: ctx.actor.id,
        nonce: t.biz.esign.nonceOf(challenge.challengeId) ?? '',
      });
      return upversion.activate(ctx, version, { challengeId: challenge.challengeId, idToken });
    },
  };
}

/** Terme codé synthétique dans une version. */
export function synthTerm(version: string, lltCode: number, ptCode: number, socCode: number) {
  return { meddraVersion: version, lltCode, ptCode, primarySocCode: socCode };
}

/**
 * Sections complètes d'un cas grave canadien codées dans le jeu synthétique : réaction 1 sur le
 * LLT `19999102` (non courant en 30.0), réaction 2 sur le LLT `19999105`, indication `19999104`.
 */
export function meddraSections(version = '29.1'): Record<string, unknown> {
  const base = fullSections();
  const products = (base.products as Record<string, unknown>[]).map((p) => ({
    ...p,
    indications: [
      { term: synthTerm(version, C.lltDrugIneffective, C.ptLackOfEffect, C.socGeneral) },
    ],
  }));
  return {
    ...base,
    products,
    reactions: [
      {
        seq: 1,
        verbatim: 'SYNTH somnolence importante',
        verbatimLanguage: 'fre',
        term: synthTerm(version, C.lltFeelingDrowsy, C.ptDrowsiness, C.socNervous),
        seriousHospital: true,
        seriousnessSource: 'reporter',
        country: 'CA',
      },
      {
        seq: 2,
        verbatim: 'SYNTH mal de tête',
        verbatimLanguage: 'fre',
        term: synthTerm(version, C.lltHeadPain, C.ptHeadache, C.socNervous),
        seriousnessSource: 'reporter',
        country: 'CA',
      },
    ],
  };
}
