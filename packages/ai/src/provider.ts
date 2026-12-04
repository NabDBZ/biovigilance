/**
 * Interface `LlmProvider` (IA-01 §5.1) : le code de BioVigil ne dépend **pas** d'un modèle précis.
 * Ergo sur Bedrock, un modèle auto-hébergé et le faux fournisseur en sont des implémentations ;
 * changer d'option = changer la configuration (`m2.ai.provider`), pas le code.
 *
 * Règles communes : aucune action possible par le modèle (pas d'outils) ; la sortie est un JSON
 * validé par le schéma zod de la requête ; aucune PII ni texte de source dans les journaux ou les
 * erreurs.
 *
 * @packageDocumentation
 */
import type { AiProviderKind } from '@biovigil/contracts/ai';
import type { z } from 'zod';

/** Message d'une conversation (le modèle n'a pas d'outils). */
export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Requête de génération. */
export interface LlmGenerateRequest<T> {
  /** Consignes système (version de prompt numérotée, lot L4). */
  system: string;
  messages: readonly LlmMessage[];
  /** Schéma de la sortie structurée attendue. */
  schema: z.ZodType<T>;
  /** Plafond de jetons de sortie de cet appel. */
  maxOutputTokens: number;
  signal?: AbortSignal;
}

/** Consommation de jetons d'un appel. */
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Résultat d'une génération. */
export interface LlmGenerateResult<T> {
  output: T;
  usage: LlmUsage;
  /** Identifiant du modèle réellement utilisé (audit, manifeste de signature). */
  modelId: string;
  latencyMs: number;
}

/** Fournisseur de modèle de langage. */
export interface LlmProvider {
  readonly kind: AiProviderKind;
  /**
   * Vrai si l'appel sort de l'infrastructure de Biomed (communication à une organisation, contrôlée
   * par `TransferGuard`) ; faux pour le faux fournisseur.
   */
  readonly external: boolean;
  generate<T>(request: LlmGenerateRequest<T>): Promise<LlmGenerateResult<T>>;
}

/** Estimation prudente du nombre de jetons d'un texte (≈ 4 caractères par jeton, arrondi haut). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
