/**
 * Fournisseurs Nest des services de domaine de M1 ajoutés lot après lot (cas, RSI, triage,
 * échéances). Séparés du module pour que chaque lot n'ajoute qu'une entrée.
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';

/** Fournisseurs des services de domaine (au-delà de la réception). */
export const M1_SERVICE_FACTORIES: Provider[] = [];
