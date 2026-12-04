/**
 * Validation de la configuration du pipeline au démarrage : structure (zod), sections = liste
 * fermée des sections IA, motifs compilables, rubriques d'articles déclarées. Une configuration
 * invalide empêche le montage du module (jamais de sélection silencieusement vide).
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';
import { ASR_HC_AI_SECTION_IDS, AI_SOURCE_TYPES } from '@biovigil/contracts/ai';
import { z } from 'zod';
import type { DraftingConfig } from './drafting.config.js';

const pattern = z.string().refine((p) => {
  try {
    new RegExp(p, 'iu');
    return true;
  } catch {
    return false;
  }
}, 'motif invalide');

const ruleSchema = z.discriminatedUnion('from', [
  z.object({ from: z.literal('monograph'), sectionPath: z.array(pattern).min(1) }).strict(),
  z.object({ from: z.literal('article'), categories: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ from: z.literal('notice'), withinReportPeriod: z.literal(true) }).strict(),
]);

const sectionSchema = z
  .object({
    rules: z.array(ruleSchema),
    fts: z
      .object({
        query: z.object({ en: z.string().min(1), fr: z.string().min(1) }).strict(),
        sourceTypes: z
          .array(z.enum(AI_SOURCE_TYPES.filter((t) => t !== 'snapshot_aggregate') as [string]))
          .min(1),
        limit: z.number().int().min(0).max(50),
      })
      .strict()
      .optional(),
    aggregates: z.array(z.string().regex(/^[a-z][a-z0-9_.]*$/)),
    maxPassages: z.number().int().min(0).max(150),
  })
  .strict();

/** Schéma de la configuration. */
export const draftingConfigSchema = z
  .object({
    sections: z.record(z.string(), sectionSchema),
    articleCategories: z.record(
      z.string().regex(/^[a-z][a-z0-9_]*$/),
      z.object({ patterns: z.array(pattern).min(1) }).strict(),
    ),
    maxPackageChars: z.number().int().min(1).max(200_000),
    maxOutputTokens: z.number().int().min(1).max(100_000),
    noticesRequireSubstanceMention: z.boolean(),
    maxRunsPerProcess: z.number().int().min(1).max(10),
  })
  .strict()
  .superRefine((c, ctx) => {
    const keys = Object.keys(c.sections).sort();
    const expected = [...ASR_HC_AI_SECTION_IDS].sort();
    if (keys.join() !== expected.join()) {
      ctx.addIssue({ code: 'custom', path: ['sections'], message: 'sections IA attendues' });
    }
    for (const [id, s] of Object.entries(c.sections)) {
      for (const r of s.rules) {
        if (r.from !== 'article') continue;
        for (const cat of r.categories) {
          if (cat !== '*' && !(cat in c.articleCategories)) {
            ctx.addIssue({ code: 'custom', path: ['sections', id], message: `rubrique ${cat}` });
          }
        }
      }
    }
  });

/** Valide la configuration (erreur `VALIDATION` sans valeur sinon). */
export function validateDraftingConfig(config: DraftingConfig): DraftingConfig {
  const r = draftingConfigSchema.safeParse(config);
  if (!r.success) {
    throw new BiovigilError('VALIDATION', 'm2.errors.ai_selection_config_invalid', {
      issues: r.error.issues.map((i) => i.path.map(String).join('.') || '(racine)'),
    });
  }
  return config;
}
