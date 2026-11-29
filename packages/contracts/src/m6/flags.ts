/**
 * Indicateurs de configuration de M6 (CLAUDE.md §7), déclarés au manifeste (`featureFlags`,
 * INT-15). Chaque indicateur porte sa **valeur prudente**, appliquée tant qu'aucun changement
 * n'est approuvé. Les références `QO-NN` renvoient à `annexes/QUESTIONS_OUVERTES.md`.
 *
 * @packageDocumentation
 */
import type { RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Barrière globale du mode direct (§11.1) : désactivée tant que M7 n'a rien qualifié. */
export const M6_FLAG_DIRECT_MODE = 'm6.direct_mode.enabled';
/** L'API ESG NextGen achemine vers le centre « HC » (QO-25). */
export const M6_FLAG_CESG_API_HC_ROUTING = 'm6.cesg_api.hc_routing_confirmed';
/** Profil AS2 de Canada Vigilance confirmé par le TPMO (QO-01). */
export const M6_FLAG_CVP_PROFILE = 'm6.cvp.profile_confirmed';
/** Envoi réel de courriel par la boîte partagée (Graph ou SMTP non choisi, QO-52). */
export const M6_FLAG_EMAIL_ENABLED = 'm6.email.enabled';
/** Fournisseur de télécopie hébergé au Canada branché (QO-58) ; sinon saisie manuelle consignée. */
export const M6_FLAG_FAX_PROVIDER = 'm6.fax.provider_enabled';
/** Règles de validation eCTD de Santé Canada confirmées (QO-27) ; sinon avertissements à justifier. */
export const M6_FLAG_ECTD_RULES_CONFIRMED = 'm6.ectd.rules_confirmed';
/** Liste officielle des extensions permises en non-eCTD (A08) obtenue (QO-27). */
export const M6_FLAG_NONECTD_EXTENSIONS_CONFIRMED = 'm6.nonectd.extensions_confirmed';
/** Correspondance des contrôles PDF BioVigil avec les codes B01 à B49 confirmée (QO-27). */
export const M6_FLAG_PDF_HC_MAPPING_CONFIRMED = 'm6.pdf.hc_mapping_confirmed';
/** Lecture automatique de la page des versions REP (sinon tâche de vérification manuelle). */
export const M6_FLAG_REP_WATCH_FETCH = 'm6.rep_watch.fetch_enabled';

function flag(
  key: string,
  approverRole: RoleCode,
  rationale: string,
  openQuestion?: string,
): FeatureFlagDef {
  return {
    key,
    prudentDefault: false,
    descriptionKey: `m6.flags.${key.slice(3).replace(/\./g, '_')}`,
    approverRole,
    rationale,
    ...(openQuestion ? { openQuestion } : {}),
  };
}

/** Indicateurs de M6 (tous à `false` par défaut : valeur prudente). */
export const M6_FEATURE_FLAGS: readonly FeatureFlagDef[] = [
  flag(
    M6_FLAG_DIRECT_MODE,
    'qa',
    'aucun connecteur qualifié (OQ/PQ M7) : mode paquet seul',
    'QO-25',
  ),
  flag(
    M6_FLAG_CESG_API_HC_ROUTING,
    'regulatory_affairs',
    'portée HC de l’API NextGen non confirmée',
    'QO-25',
  ),
  flag(M6_FLAG_CVP_PROFILE, 'regulatory_affairs', 'profil AS2 CVP à obtenir du TPMO', 'QO-01'),
  flag(
    M6_FLAG_EMAIL_ENABLED,
    'admin_system',
    'boîte partagée M365 et EFVP non faites : aucun envoi réel',
    'QO-52',
  ),
  flag(
    M6_FLAG_FAX_PROVIDER,
    'admin_system',
    'fournisseur de télécopie non choisi : saisie manuelle consignée',
    'QO-58',
  ),
  flag(
    M6_FLAG_ECTD_RULES_CONFIRMED,
    'regulatory_affairs',
    'règles eCTD non lues : constats à justifier',
    'QO-27',
  ),
  flag(
    M6_FLAG_NONECTD_EXTENSIONS_CONFIRMED,
    'regulatory_affairs',
    'liste A08 non fournie par la spec',
    'QO-27',
  ),
  flag(M6_FLAG_PDF_HC_MAPPING_CONFIRMED, 'regulatory_affairs', 'détail B01 à B49 non lu', 'QO-27'),
  flag(
    M6_FLAG_REP_WATCH_FETCH,
    'regulatory_affairs',
    'lecture du site public non qualifiée : vérification manuelle',
  ),
];
