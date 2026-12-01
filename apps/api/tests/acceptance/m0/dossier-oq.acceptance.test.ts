// Tests d'acceptation M0 — dossier de preuves OQ (lot M0-58). Titres identiques à
// `dossier-oq.feature`. Aucune pièce signée n'est fabriquée : elles restent « missing ».
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PII_FLOWS,
  blockingPieces,
  evaluateGoLive,
  readDossier,
  verifyDossier,
} from '../../../src/m0-core/privacy/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const dir = path.join(root, 'docs/validation/m0-oq-evidence');
const read = (f: string) => readFileSync(path.join(dir, f), 'utf8');

describe('Fonctionnalité: Dossier de preuves de qualification opérationnelle', () => {
  it('@REQ-M0-001 @REQ-M0-004 @REQ-M0-006 @REQ-M0-007 @REQ-M0-055 @REQ-M0-059 Scénario: Preuves documentaires préalables à la mise en service (vérification par M7)', () => {
    const d = readDossier(dir);
    // Étant donné le dossier : empreintes valides, chaque pièce citée à une exigence existante.
    expect(verifyDossier(dir, d)).toEqual([]);
    const matrix = JSON.parse(
      readFileSync(path.join(root, 'docs/validation/traceability/matrix.json'), 'utf8'),
    ) as { requirements: { code: string }[] };
    const known = new Set(matrix.requirements.map((r) => r.code));
    for (const p of d.pieces)
      for (const r of p.reqs) expect(known.has(r), `${p.id}: ${r}`).toBe(true);
    // Alors il contient les pièces documentaires attendues, pour chacune des exigences.
    const covered = new Set(d.pieces.flatMap((p) => p.reqs));
    for (const r of ['001', '004', '006', '007', '055', '059']) {
      expect(covered.has(`REQ-M0-${r}`)).toBe(true);
    }
    expect(read('plan-de-validation.md')).toMatch(/fondée sur le risque/);
    expect(read('plan-de-validation.md')).toMatch(/catégorie 5/);
    expect(read('evaluation-periodique.md')).toMatch(/annuelle/);
    const ententes = read('ententes-tiers.md');
    for (const mot of ['non-conservation', 'usage limité', 'avis', 'service délégué']) {
      expect(ententes).toContain(mot);
    }
    const inv = read('inventaire-pii-flux.md');
    for (const f of PII_FLOWS) expect(inv).toContain(f.id);
    // Et la mise en production est bloquée tant qu'une pièce manque.
    const go = evaluateGoLive(d);
    expect(go.allowed).toBe(false);
    expect(go.blocking).toEqual(
      expect.arrayContaining([
        'hosting_agreement_signed',
        'efvp_approved',
        'validation_report_approved',
      ]),
    );
    // Toutes signées : la garde s'ouvre ; une seule retirée la referme.
    const signed = {
      ...d,
      pieces: d.pieces.map((p) => ({ ...p, state: 'signed' as const })),
    };
    expect(blockingPieces(signed)).toEqual([]);
    expect(evaluateGoLive(signed).allowed).toBe(true);
    const one = {
      ...signed,
      pieces: signed.pieces.map((p, i) => (i === 0 ? { ...p, state: 'missing' as const } : p)),
    };
    expect(evaluateGoLive(one).allowed).toBe(false);
  });

  it('une empreinte divergente ou une pièce du dépôt déclarée signée est refusée', () => {
    const d = readDossier(dir);
    const tampered = {
      ...d,
      pieces: d.pieces.map((p, i) =>
        i === 0 ? { ...p, sha256: '0'.repeat(64), state: 'signed' as const } : p,
      ),
    };
    expect(verifyDossier(dir, tampered)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('empreinte divergente'),
        expect.stringContaining('ne peut pas être déclarée signée'),
      ]),
    );
  });
});
