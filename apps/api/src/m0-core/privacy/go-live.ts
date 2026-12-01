/**
 * Dossier de preuves OQ et garde de mise en production (lot M0-58 ; REQ-M0-004, 006, 007, 055,
 * 059). `release.go_live_allowed` est vrai seulement si chaque pièce requise du dossier
 * `docs/validation/m0-oq-evidence/dossier.json` est `signed` ; une pièce `missing` ou `drafted`
 * bloque la mise en production. Les pièces signées par des tiers ou par la direction ne sont jamais
 * produites par le code.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** État d'une pièce. */
export type EvidenceState = 'missing' | 'drafted' | 'signed';

/** Pièce du dossier. */
export interface EvidencePiece {
  id: string;
  title: string;
  reqs: string[];
  /** Fichier du dossier (relatif), absent pour une pièce générée ou signée dans BioVigil. */
  file?: string;
  sha256?: string;
  /** Rédigée dans le dépôt ou à déposer et signer dans BioVigil. */
  kind: 'repository' | 'signed_in_biovigil';
  state: EvidenceState;
  required: boolean;
}

/** Manifeste du dossier. */
export interface OqDossier {
  schemaVersion: 1;
  module: 'm0';
  pieces: EvidencePiece[];
}

/** Lit le manifeste. */
export function readDossier(dir: string): OqDossier {
  return JSON.parse(readFileSync(path.join(dir, 'dossier.json'), 'utf8')) as OqDossier;
}

/** Contrôle d'intégrité : empreintes des fichiers et cohérence des états. */
export function verifyDossier(dir: string, d: OqDossier): string[] {
  const problems: string[] = [];
  for (const p of d.pieces) {
    if (p.file) {
      const hash = createHash('sha256')
        .update(readFileSync(path.join(dir, p.file)))
        .digest('hex');
      if (hash !== p.sha256) problems.push(`${p.id}: empreinte divergente`);
    } else if (p.kind === 'repository') {
      problems.push(`${p.id}: fichier absent`);
    }
    if (p.kind === 'repository' && p.state === 'signed') {
      problems.push(`${p.id}: une pièce du dépôt ne peut pas être déclarée signée`);
    }
  }
  return problems;
}

/** Pièces qui bloquent la mise en production. */
export function blockingPieces(d: OqDossier): string[] {
  return d.pieces.filter((p) => p.required && p.state !== 'signed').map((p) => p.id);
}

/** Valeur du drapeau `release.go_live_allowed`. */
export function evaluateGoLive(d: OqDossier): { allowed: boolean; blocking: string[] } {
  const blocking = blockingPieces(d);
  return { allowed: blocking.length === 0, blocking };
}
