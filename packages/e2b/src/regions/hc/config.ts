/**
 * Configuration du profil régional Santé Canada (Canada Vigilance).
 * Valeurs par défaut = valeurs prudentes de la spec M1 §6 et de QUESTIONS_OUVERTES.md
 * (QO-01, QO-02, QO-07, QO-08, QO-10). Toute valeur « à confirmer » reste désactivable.
 * Les identifiants N.1.3/N.1.4 sont attribués par le BGRPC (QO-01) : aucun défaut n'est fourni.
 */
import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .enum(['true', 'false'])
    .default(def ? 'true' : 'false')
    .transform((v) => v === 'true');

export const HcProfileEnvSchema = z.object({
  /** REQ-M1-019 / QO-01 : R2 tant que le BGRPC n'a pas confirmé R3. */
  HC_CV_FORMAT: z.enum(['R2', 'R3']).default('R2'),
  HC_REGIONAL_PROFILE: z.string().min(1).default('hc-cv-r2@draft'),
  /** QO-07 / Q-09 : identité du déclarant masquée (nullFlavor MSK). */
  TRANSMIT_REPORTER_IDENTITY_TO_HC: bool(false),
  /** QO-07 : date de naissance masquée, âge transmis. */
  TRANSMIT_PATIENT_DOB_TO_HC: bool(false),
  /** QO-02 : articles de littérature non joints (C.4.r.2). */
  FLAG_LIT_ATTACH: bool(false),
  /** QO-02 : pièces jointes non jointes (C.1.6.1.r.2). */
  HC_CV_ATTACHMENTS_ALLOWED: bool(false),
  /** QO-10 / Q-12 : EDQM Standard Terms désactivés, texte libre. */
  HC_EDQM_TERMS_ENABLED: bool(false),
  /** QO-08 : H.1 en anglais + H.5.r en français. */
  HC_REQUIRE_FR_SUMMARY: bool(true),
  /** QO-01 : identifiants BGRPC (à obtenir) ; sans eux, la génération pour HC est bloquée. */
  HC_CV_SENDER_ID: z.string().min(1).optional(),
  HC_CV_RECEIVER_ID: z.string().min(1).optional(),
});

export type HcProfileConfig = z.infer<typeof HcProfileEnvSchema>;

export class HcConfigError extends Error {
  constructor(public readonly variables: string[]) {
    // Seulement les noms de variables, jamais leurs valeurs.
    super(`configuration du profil HC invalide : ${variables.join(', ')}`);
    this.name = 'HcConfigError';
  }
}

export function loadHcProfileConfig(env: Record<string, string | undefined> = {}): HcProfileConfig {
  const r = HcProfileEnvSchema.safeParse(env);
  if (!r.success)
    throw new HcConfigError([...new Set(r.error.issues.map((i) => String(i.path[0])))]);
  return r.data;
}

export const DEFAULT_HC_PROFILE: HcProfileConfig = loadHcProfileConfig({});
