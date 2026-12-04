/**
 * Registre des consignes versionnées (IA-01 §5.3 étape 2, §8 « Modèle qui change ») : une version
 * = un dossier `asr-hc-v<n>/` du dépôt, en français et en anglais (langue du rapport,
 * `M2PeriodicReport.language`). La version active est fixée ici ; son empreinte (SHA-256 de toutes
 * les consignes, dans l'ordre des sections) est conservée avec chaque exécution.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { ASR_HC_AI_SECTION_IDS, type AsrHcAiSectionId } from '@biovigil/contracts/ai';
import type { Locale } from '@biovigil/contracts';
import { EN as V1_EN } from './asr-hc-v1/en.js';
import { FR as V1_FR } from './asr-hc-v1/fr.js';
import type { PromptSet } from './types.js';

export type { PromptSet } from './types.js';

/** Version publiée des consignes. */
export interface PromptVersion {
  /** Numéro (format `aiDraftInputPackageSchema.promptVersion`). */
  version: string;
  sets: Readonly<Record<Locale, PromptSet>>;
}

/** Versions connues (ajout seulement). */
export const PROMPT_VERSIONS: readonly PromptVersion[] = [
  { version: 'asr-hc-v1', sets: { fr: V1_FR, en: V1_EN } },
];

/** Version active. */
export const ACTIVE_PROMPT_VERSION = 'asr-hc-v1';

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

/** Consignes résolues d'une version. */
export interface ResolvedPrompts {
  version: string;
  /** Empreinte de l'ensemble des consignes (FR puis EN, dans l'ordre des sections). */
  sha256: string;
  instructions(section: AsrHcAiSectionId, language: Locale): { text: string; sha256: string };
}

/** Résout une version (la version active par défaut). */
export function resolvePrompts(version = ACTIVE_PROMPT_VERSION): ResolvedPrompts {
  const v = PROMPT_VERSIONS.find((p) => p.version === version);
  if (!v) throw new RangeError(`version de consignes inconnue : ${version}`);
  const all = (['fr', 'en'] as const).flatMap((l) =>
    ASR_HC_AI_SECTION_IDS.map((s) => `${l}|${s}|${v.sets[l][s]}`),
  );
  return {
    version: v.version,
    sha256: sha(all.join('\n')),
    instructions(section, language) {
      const text = v.sets[language][section];
      return { text, sha256: sha(text) };
    },
  };
}
