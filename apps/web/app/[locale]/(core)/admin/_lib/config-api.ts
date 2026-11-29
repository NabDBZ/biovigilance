/**
 * Client typé des écrans d'administration de M0 (lot M0-50) : paramètres et flags (E16),
 * inventaire du système (E18). Schémas de `@biovigil/contracts`.
 */
import { configChangeInputSchema, m0Api, pageSchema } from '@biovigil/contracts';
import { z } from 'zod';
import { parseInput, request } from '../../documents/_lib/api-client';

export type ConfigChange = z.infer<typeof m0Api.configChangeViewSchema>;
export type FeatureFlag = z.infer<typeof m0Api.featureFlagViewSchema>;
export type SystemInfo = z.infer<typeof m0Api.systemInfoResponseSchema>;
export type ConfigChangeInput = z.infer<typeof configChangeInputSchema>;

export const configApi = {
  settings: async () => request('GET', '/settings', { schema: m0Api.settingsResponseSchema }),

  flags: async () =>
    request('GET', '/feature-flags', { schema: z.array(m0Api.featureFlagViewSchema) }),

  changes: async () =>
    request('GET', '/config-changes', {
      query: { limit: 100 },
      schema: pageSchema(m0Api.configChangeViewSchema),
    }),

  propose: async (input: ConfigChangeInput) =>
    request('POST', '/config-changes', {
      body: parseInput(configChangeInputSchema, input),
      schema: m0Api.configChangeViewSchema,
    }),

  approve: async (id: string, reason: string) =>
    request('POST', `/config-changes/${encodeURIComponent(id)}/approve`, {
      body: parseInput(m0Api.reasonBodySchema, { reason }),
      schema: m0Api.configChangeViewSchema,
    }),

  reject: async (id: string, reason: string) =>
    request('POST', `/config-changes/${encodeURIComponent(id)}/reject`, {
      body: parseInput(m0Api.reasonBodySchema, { reason }),
      schema: m0Api.configChangeViewSchema,
    }),

  systemInfo: async () =>
    request('GET', '/system/info', { schema: m0Api.systemInfoResponseSchema }),
};

/** Valeur JSON affichée de façon compacte. */
export function formatValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** Analyse une valeur saisie : JSON si possible, sinon chaîne. */
export function parseValue(raw: string): z.infer<typeof configChangeInputSchema>['proposed'] {
  const text = raw.trim();
  try {
    return JSON.parse(text) as z.infer<typeof configChangeInputSchema>['proposed'];
  } catch {
    return text;
  }
}
