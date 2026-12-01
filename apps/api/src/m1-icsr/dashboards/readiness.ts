/**
 * Prérequis de déclaration électronique (REQ-M1-018) : Biomed doit s'inscrire comme partenaire
 * commercial auprès du BGRPC de Canada Vigilance avant la première vente ; les identifiants
 * d'expéditeur et de destinataire, les spécifications régionales et les essais préalables s'obtiennent
 * du BGRPC (questions ouvertes Q-01 et suivantes). Tant que ces identifiants ne sont pas configurés,
 * les messages portent `UNCONFIGURED` et le tableau de bord l'affiche.
 *
 * @packageDocumentation
 */
import type { HcProfileConfig } from '@biovigil/e2b';

/** État de préparation de la déclaration électronique. */
export interface HcRegistrationReadiness {
  /** Tous les prérequis de configuration sont en place. */
  ready: boolean;
  /** Clés de configuration manquantes. */
  missing: ('HC_CV_SENDER_ID' | 'HC_CV_RECEIVER_ID')[];
  /** Format de transmission configuré (R2 en repli, QO-01). */
  format: string;
}

/** Évalue la préparation d'après le profil Santé Canada. */
export function hcRegistrationReadiness(cfg: HcProfileConfig): HcRegistrationReadiness {
  const missing: HcRegistrationReadiness['missing'] = [];
  if (!cfg.HC_CV_SENDER_ID) missing.push('HC_CV_SENDER_ID');
  if (!cfg.HC_CV_RECEIVER_ID) missing.push('HC_CV_RECEIVER_ID');
  return { ready: missing.length === 0, missing, format: String(cfg.HC_CV_FORMAT) };
}
