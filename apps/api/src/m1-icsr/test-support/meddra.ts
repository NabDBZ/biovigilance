/**
 * Banc d'essai MedDRA (lots M1-13 et M1-14) sur le banc de M1 : dépôt MedDRA en mémoire, source
 * de fichiers téléversés en mémoire, chargement et activation du jeu **SYNTHETIC — NOT MedDRA**.
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import {
  syntheticMeddraZip,
  type SYNTHETIC_MEDDRA_VERSIONS,
} from '../meddra/fixtures/synthetic.js';
import { InMemoryMeddraFileSource, MeddraService } from '../meddra/meddra.service.js';
import { InMemoryMeddraStore } from '../meddra/store.js';
import { createM1TestBed, type M1TestBed } from './setup.js';

/** Banc d'essai MedDRA. */
export interface MeddraTestBed extends M1TestBed {
  meddraStore: InMemoryMeddraStore;
  meddraFiles: InMemoryMeddraFileSource;
  meddra: MeddraService;
  /** Téléverse les ZIP EN et FR synthétiques d'une version ; renvoie leurs identifiants. */
  uploadSynthetic(version: (typeof SYNTHETIC_MEDDRA_VERSIONS)[number]): UUID[];
  /** Téléverse et charge une version synthétique (admin_system). */
  loadSynthetic(
    version: (typeof SYNTHETIC_MEDDRA_VERSIONS)[number],
  ): ReturnType<MeddraService['loadVersion']>;
}

let fileSeq = 0;

/** Crée le banc d'essai MedDRA. */
export function createMeddraTestBed(now?: string): MeddraTestBed {
  const t = createM1TestBed(now);
  const meddraStore = new InMemoryMeddraStore((tx, fn) => t.core.transactions.onRollback(tx, fn));
  const meddraFiles = new InMemoryMeddraFileSource();
  const meddra = new MeddraService(t.platform, meddraStore, meddraFiles);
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
    uploadSynthetic,
    loadSynthetic: (version) =>
      meddra.loadVersion(t.as('admin_system'), {
        version,
        releasedAt: version === '29.1' ? '2026-09-01' : '2027-03-01',
        fileIds: uploadSynthetic(version),
        languages: ['en', 'fr'],
      }),
  };
}
