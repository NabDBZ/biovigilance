/**
 * Gabarits fournis par M0 (lot M0-34 ; §10.1, REQ-M0-033) : 10 gabarits FR et EN en JSON TipTap
 * (`templates/core/<code>.<langue>.json`) et leur catalogue (titres, plan de signatures).
 * {@link seedCoreTemplates} les crée comme documents `template` (signés ensuite par le circuit
 * documentaire : un gabarit n'est utilisable qu'une fois signé).
 *
 * @packageDocumentation
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { JsonValue, RequestContext, SignaturePlanStep, UUID } from '@biovigil/contracts';

const DIR = fileURLToPath(new URL('../../templates/core/', import.meta.url));

/** Entrée du catalogue. */
export interface CoreTemplateDef {
  code: string;
  titleFr: string;
  titleEn: string;
  signaturePlan: { order: number; meaning: SignaturePlanStep['meaning']; role?: string }[];
}

/** Catalogue des gabarits de M0. */
export function coreTemplateCatalogue(): CoreTemplateDef[] {
  return JSON.parse(readFileSync(`${DIR}catalogue.json`, 'utf8')) as CoreTemplateDef[];
}

/** Contenu TipTap d'un gabarit dans une langue. */
export function coreTemplateContent(code: string, language: 'fr' | 'en'): JsonValue {
  if (!/^TPL-CORE-[A-Z-]+$/.test(code)) throw new Error('code de gabarit invalide');
  return JSON.parse(readFileSync(`${DIR}${code}.${language}.json`, 'utf8')) as JsonValue;
}

/** Dépôt minimal pour créer les gabarits. */
export interface TemplateCreator {
  create(ctx: RequestContext, input: never): Promise<{ id: UUID; number: string }>;
}

/** Crée les gabarits de M0 (FR et EN) comme documents `template` en brouillon. */
export async function seedCoreTemplates(
  repository: TemplateCreator,
  ctx: RequestContext,
  classificationCode: string,
): Promise<{ code: string; language: 'fr' | 'en'; documentId: UUID; number: string }[]> {
  const out: { code: string; language: 'fr' | 'en'; documentId: UUID; number: string }[] = [];
  for (const t of coreTemplateCatalogue()) {
    for (const language of ['fr', 'en'] as const) {
      const doc = await repository.create(ctx, {
        type: 'template',
        title: `${t.code} — ${language === 'fr' ? t.titleFr : t.titleEn}`,
        module: 'm0',
        language,
        classificationCode,
        source: { kind: 'generated', tiptapJson: coreTemplateContent(t.code, language) },
        ...(t.signaturePlan.length
          ? {
              signaturePlanOverride: t.signaturePlan.map((s) => ({
                order: s.order,
                meaning: s.meaning,
                ...(s.role ? { assigneeRole: s.role } : {}),
              })),
            }
          : {}),
      } as never);
      out.push({ code: t.code, language, documentId: doc.id, number: doc.number });
    }
  }
  return out;
}
