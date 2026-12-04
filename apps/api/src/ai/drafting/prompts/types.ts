/**
 * Types des consignes versionnées.
 *
 * @packageDocumentation
 */
import type { AsrHcAiSectionId } from '@biovigil/contracts/ai';

/** Consignes d'une langue : une par section ciblable par l'IA (liste fermée). */
export type PromptSet = Readonly<Record<AsrHcAiSectionId, string>>;
