/**
 * Fournisseurs et contrôleurs de M6 ajoutés lot après lot (file d'envoi, transport AS2,
 * paquets, canal CVP). Séparés du module pour que chaque lot n'ajoute qu'une entrée.
 *
 * @packageDocumentation
 */
import type { Provider, Type } from '@nestjs/common';

/** Configuration complémentaire de `forRoot` (lots suivants). */
export type M6ExtraConfig = object;

/** Contrôleurs des lots suivants. */
export const M6_EXTRA_CONTROLLERS: Type[] = [];

/** Fournisseurs des lots suivants. */
export function m6ExtraProviders(_config: M6ExtraConfig): Provider[] {
  return [];
}
