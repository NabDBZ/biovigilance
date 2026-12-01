/**
 * Documents M0 des instantanés, rapports et définitions de M8 : contenu TipTap simple, plan de
 * signatures et défi de signature. Les signatures passent toujours par `@biovigil/esign`
 * (défi + jeton OIDC frais) ; M8 ne signe jamais lui-même.
 *
 * @packageDocumentation
 */
import type {
  DocumentView,
  RequestContext,
  SignatureChallenge,
  SignatureMeaning,
  SignaturePlanStep,
  UUID,
} from '@biovigil/contracts';
import { m8Ref, type M8Platform } from './platform.js';

/** Classe de classement des documents de M8 (nœud amorcé par `seed/m8`). */
export const M8_CLASSIFICATION_CODE = 'M8-STATS';

/** Contenu TipTap : un titre et des paragraphes. */
export function tiptap(title: string, lines: readonly string[]) {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] },
      ...lines
        .filter((l) => l.length > 0)
        .map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })),
    ],
  };
}

/** Crée un document de M8 (type `report`, confidentiel) lié à l'entité de M8. */
export async function createM8Document(
  p: M8Platform,
  ctx: RequestContext,
  input: {
    title: string;
    lines: readonly string[];
    entityType: string;
    entityId: string;
    plan: SignaturePlanStep[];
    language?: 'fr' | 'en';
  },
): Promise<DocumentView> {
  return p.documents.create(ctx, {
    type: 'report',
    title: input.title,
    module: 'm8',
    language: input.language ?? 'fr',
    confidentiality: 'confidential',
    classificationCode: M8_CLASSIFICATION_CODE,
    links: [{ entity: m8Ref(input.entityType, input.entityId) }],
    source: { kind: 'generated', tiptapJson: tiptap(input.title, input.lines) },
    signaturePlanOverride: input.plan,
  });
}

/** Défi de signature d'une version de document pour une signification. */
export function signChallenge(
  p: M8Platform,
  ctx: RequestContext,
  documentVersionId: UUID,
  meaning: SignatureMeaning,
): Promise<SignatureChallenge> {
  return p.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId },
    meaning,
  });
}
