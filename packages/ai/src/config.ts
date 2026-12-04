/**
 * Lecture de la configuration de l'IA (IA-01 §5.1) :
 *
 * - **registre de configuration** de M0 (`SettingsService.flag` / `.value`) pour l'indicateur
 *   `m2.ai.asr_drafting.enabled` et les paramètres `m2.ai.*` ; une clé absente, illisible ou invalide vaut
 *   sa **valeur prudente** (`AI_PRUDENT_SETTINGS` : tout désactivé) ;
 * - **environnement** par `@biovigil/config` pour l'interrupteur d'exploitation
 *   `AI_DRAFTING_KILL_SWITCH` (coupe tout, quelle que soit la configuration approuvée).
 *
 * Aucun secret n'est lu ici : les identifiants du fournisseur relèvent du coffre de l'environnement
 * et de la chaîne d'authentification du client injecté.
 *
 * @packageDocumentation
 */
import { loadConfig } from '@biovigil/config';
import type { JsonValue, SettingsService } from '@biovigil/contracts';
import {
  AI_ASR_DRAFTING_FLAG,
  AI_PRUDENT_SETTINGS,
  AI_SETTING_KEYS,
  aiSettingsSchema,
  type AiSettings,
} from '@biovigil/contracts/ai';
import { z } from 'zod';

/** Lecteur du registre (sous-ensemble de `SettingsService`). */
export type AiSettingsReader = Pick<SettingsService, 'flag' | 'value'>;

/** Variables d'environnement de l'IA (aucun secret). */
export const aiEnvSchema = z.object({
  /** `true` coupe toute génération (exploitation, incident), quelle que soit la configuration. */
  AI_DRAFTING_KILL_SWITCH: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});
/** Variables d'environnement de l'IA. */
export type AiEnv = z.infer<typeof aiEnvSchema>;

/** Charge les variables d'environnement de l'IA (`ConfigError` sans valeur si invalide). */
export function loadAiEnv(env: Record<string, string | undefined> = process.env): AiEnv {
  return loadConfig(aiEnvSchema, env);
}

/** Résultat de la lecture : paramètres effectifs et clés ramenées à leur valeur prudente. */
export interface LoadedAiSettings {
  settings: AiSettings;
  /** Clés illisibles ou invalides, remplacées par leur valeur prudente (noms seulement). */
  fallbacks: string[];
}

async function read(reader: AiSettingsReader, key: string): Promise<JsonValue | undefined> {
  try {
    return await reader.value(key);
  } catch {
    return undefined;
  }
}

/**
 * Lit les paramètres de l'IA dans le registre ; chaque clé invalide vaut sa valeur prudente.
 * L'interrupteur d'environnement force `enabled = false`.
 */
export async function loadAiSettings(
  reader: AiSettingsReader,
  env: AiEnv = { AI_DRAFTING_KILL_SWITCH: false },
): Promise<LoadedAiSettings> {
  const fallbacks: string[] = [];
  let enabled = AI_PRUDENT_SETTINGS.enabled;
  try {
    enabled = (await reader.flag(AI_ASR_DRAFTING_FLAG)) === true;
  } catch {
    fallbacks.push(AI_ASR_DRAFTING_FLAG);
  }
  const shape = aiSettingsSchema.shape;
  const out: Record<string, unknown> = { enabled: enabled && !env.AI_DRAFTING_KILL_SWITCH };
  for (const [name, key] of Object.entries(AI_SETTING_KEYS) as [
    keyof typeof AI_SETTING_KEYS,
    string,
  ][]) {
    const raw = await read(reader, key);
    const parsed = shape[name].safeParse(raw);
    if (parsed.success) {
      out[name] = parsed.data;
    } else {
      out[name] = AI_PRUDENT_SETTINGS[name];
      fallbacks.push(key);
    }
  }
  return { settings: aiSettingsSchema.parse(out), fallbacks };
}
