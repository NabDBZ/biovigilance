/**
 * Canal E2B vers Canada Vigilance (lot M6-16 ; §11.2, REQ-M6-022, REQ-M6-023, QO-01).
 *
 * - Le message E2B est produit et validé par M1 (`@biovigil/e2b`) ; M6 le transmet tel quel,
 *   sans le réécrire ni le journaliser (aucune PII dans M6).
 * - INT-04 : la signature `submitted` du `pv_head` dans M1 vaut pour la `Submission` ; M6 scelle
 *   le paquet E2B par son seul hachage.
 * - Profil AS2 propre à CVP **à confirmer auprès du TPMO** (identifiants, algorithmes, URL,
 *   délai et format de l'ACK) : aucune valeur réelle n'est codée ; les paramètres viennent de
 *   `M6ChannelConfig` et restent sous le flag {@link M6_CVP_PROFILE_FLAG} (défaut `false`).
 *   La documentation non officielle d'un fournisseur évoque 3DES et SHA-256 : non retenue tant
 *   que le TPMO ne l'a pas confirmé (AES-256 par défaut dans la doublure de dev).
 * - Repli légal sans inscription : CIOMS I par télécopieur (REQ-M6-024), jamais par courriel.
 *
 * @packageDocumentation
 */
import { parseXml, type XmlElement } from '@biovigil/e2b';

/** Flag : profil CVP confirmé par le TPMO (QO-01 ; défaut `false`). */
export const M6_CVP_PROFILE_FLAG = 'm6.cvp.profile_confirmed';

/** Délai prudent de l'ACK E2B (`M6_E2B_ACK_OVERDUE`, 24 h, à confirmer). */
export const M6_E2B_ACK_EXPECTED_HOURS = 24;

/** Type MIME du message E2B transmis. */
export const M6_E2B_CONTENT_TYPE = 'application/xml';

function kid(e: XmlElement | undefined, name: string): XmlElement | undefined {
  return e?.children.find((c): c is XmlElement => typeof c !== 'string' && c.name === name);
}

function textOf(e: XmlElement | undefined): string | undefined {
  const t = e?.children.filter((c): c is string => typeof c === 'string').join('');
  return t?.trim() || undefined;
}

/** En-tête d'un message E2B (lot N.1.2, expéditeur N.1.3, syntaxe), sans aucune donnée clinique. */
export interface E2bEnvelope {
  batchNumber: string;
  syntax: 'R3' | 'R2';
  sender?: string;
}

/** Lit le lot N.1.2 d'un message E2B R3 (`MCCI_IN200100UV01`) ou R2 (`ichicsr`). */
export function e2bEnvelopeOf(xml: string): E2bEnvelope | undefined {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch {
    return undefined;
  }
  if (root.name === 'ichicsr') {
    const h = kid(root, 'ichicsrmessageheader');
    const batchNumber = textOf(kid(h, 'messagenumb'));
    const sender = textOf(kid(h, 'messagesenderidentifier'));
    return batchNumber ? { batchNumber, syntax: 'R2', ...(sender ? { sender } : {}) } : undefined;
  }
  if (root.name === 'MCCI_IN200100UV01') {
    const batchNumber = kid(root, 'id')?.attrs.extension;
    const sender = kid(kid(kid(root, 'sender'), 'device'), 'id')?.attrs.extension;
    return batchNumber ? { batchNumber, syntax: 'R3', ...(sender ? { sender } : {}) } : undefined;
  }
  return undefined;
}
