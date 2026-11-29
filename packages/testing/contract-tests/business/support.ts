/**
 * Outils des suites de contrat métier (réutilisables sur les vraies implémentations).
 *
 * @packageDocumentation
 */
import { expect } from 'vitest';
import {
  isBiovigilError,
  type BiovigilErrorCode,
  type EntityRef,
  type UUID,
} from '@biovigil/contracts';

/** Fournisseur de la configuration d'une suite (appelé avant chaque test). */
export type Setup<T> = () => T | Promise<T>;

/** Vérifie qu'une promesse est rejetée par une `BiovigilError` du code donné. */
export async function expectBiovigilError(
  promise: Promise<unknown>,
  code: BiovigilErrorCode,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (e) {
    caught = e;
  }
  expect(caught, `BiovigilError ${code} attendue`).toBeDefined();
  expect(isBiovigilError(caught), `BiovigilError attendue, reçu ${String(caught)}`).toBe(true);
  expect((caught as { code: string }).code).toBe(code);
}

let seq = 0;

/** Référence d'entité synthétique unique. */
export function syntheticEntity(
  module: EntityRef['module'] = 'm1',
  type = 'test_entity',
): EntityRef {
  seq += 1;
  const hex = seq.toString(16).padStart(12, '0');
  return { module, type, id: `0190a000-0000-7000-8000-${hex}` as UUID };
}

/** SHA-256 hexadécimal valide. */
export const HEX64 = /^[0-9a-f]{64}$/;
