/**
 * Présentation du paquet d'entrée au modèle (IA-01 §5.3, étape 2) : les passages sont envoyés comme
 * **données** dans un bloc JSON délimité, jamais comme instructions (défense contre l'injection de
 * consignes dans un article). Les consignes de la section vont dans le message système.
 *
 * Le texte exact des consignes est versionné par le lot L4 ; ce module ne fixe que l'enveloppe.
 *
 * @packageDocumentation
 */
import {
  asrHcAiSectionIdSchema,
  type AiDraftInputPackage,
  type AiInputItem,
} from '@biovigil/contracts/ai';
import type { LlmMessage } from './provider.js';

/** Délimiteurs du bloc de données. */
export const DATA_BLOCK = { open: '<<<BIOVIGIL_DATA', close: 'BIOVIGIL_DATA>>>' } as const;

/** Vue d'un élément envoyée au modèle (sans identifiant interne ni hachage). */
function modelView(item: AiInputItem): Record<string, unknown> {
  if (item.inputType === 'snapshot_aggregate') {
    return { label: item.label, type: item.inputType, name: item.name, value: item.value };
  }
  return {
    label: item.label,
    type: item.inputType,
    section: item.sectionPath,
    ...(item.pageStart === undefined ? {} : { pageStart: item.pageStart }),
    ...(item.pageEnd === undefined ? {} : { pageEnd: item.pageEnd }),
    text: item.text,
  };
}

/** Message utilisateur qui porte le paquet (données délimitées). */
export function packageToMessages(pkg: AiDraftInputPackage): LlmMessage[] {
  const data = {
    section: pkg.section,
    language: pkg.language,
    ...(pkg.regenerationHint ? { regenerationHint: pkg.regenerationHint } : {}),
    items: pkg.items.map(modelView),
  };
  return [
    {
      role: 'user',
      // `<` et `>` échappés : un passage ne peut pas fermer le bloc de données (injection).
      content: `${DATA_BLOCK.open}\n${JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')}\n${DATA_BLOCK.close}`,
    },
  ];
}

/** Données relues d'un message produit par {@link packageToMessages}. */
export interface PackageMessageData {
  section: AiDraftInputPackage['section'];
  language: AiDraftInputPackage['language'];
  items: { label: string; type: string; text?: string; name?: string; value?: unknown }[];
}

/** Relit le bloc de données d'une conversation (faux fournisseur, tests) ; `undefined` sinon. */
export function messagesToPackageData(
  messages: readonly LlmMessage[],
): PackageMessageData | undefined {
  for (const m of messages) {
    if (m.role !== 'user') continue;
    const start = m.content.indexOf(DATA_BLOCK.open);
    const end = m.content.lastIndexOf(DATA_BLOCK.close);
    if (start < 0 || end <= start) continue;
    try {
      const parsed = JSON.parse(
        m.content.slice(start + DATA_BLOCK.open.length, end),
      ) as PackageMessageData;
      const section = asrHcAiSectionIdSchema.safeParse(parsed.section);
      if (section.success && Array.isArray(parsed.items)) return parsed;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
