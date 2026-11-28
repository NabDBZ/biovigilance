/**
 * @biovigil/config — chargement typé de la configuration (CLAUDE.md §2 : aucun secret dans le code).
 * Les valeurs viennent des variables d'environnement ; en production, elles sont injectées
 * depuis le coffre de clés de la région retenue (01_architecture.md §8).
 */
import { z } from 'zod';

export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'validation', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().optional(),
  APP_TIMEZONE_DISPLAY: z.literal('America/Toronto').default('America/Toronto'),
  DATA_REGION: z.string().min(1).default('canada-east-dev'),
  OIDC_MODE: z.enum(['dev-stub', 'entra-id']).default('dev-stub'),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    // Le message ne contient que les noms des variables, jamais leurs valeurs.
    super(`Configuration invalide : ${issues.join(', ')}`);
    this.name = 'ConfigError';
  }
}

/** Valide un environnement contre un schéma ; ne révèle jamais les valeurs fautives. */
export function loadConfig<S extends z.ZodTypeAny>(
  schema: S,
  env: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((i: z.ZodIssue) => i.path.join('.') || '(racine)'),
    );
  }
  const value = parsed.data as z.infer<S>;
  assertProductionSafety(value as Partial<BaseEnv>);
  return value;
}

/**
 * Garde-fou : en production, le bouchon OIDC est interdit (REQ-M0 sécurité ; 03 §1.5).
 */
export function assertProductionSafety(env: Partial<BaseEnv>): void {
  if (env.NODE_ENV === 'production' && env.OIDC_MODE === 'dev-stub') {
    throw new ConfigError(['OIDC_MODE (dev-stub interdit en production)']);
  }
}
