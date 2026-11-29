/**
 * Filigrane des textes intégraux (spec §3.5, REQ-M3-013, REQ-M3-023) : « Copie à usage interne de
 * pharmacovigilance — Biomed — {utilisateur} — {date} » sur **chaque page**, côté serveur, à chaque
 * affichage et téléchargement.
 *
 * Le moteur PDF (`pdf-lib`) n'est pas une dépendance de `apps/api` (demande de contrat
 * `2026-11-29-m3-montage-api.md` §5) : en production, {@link RefusingWatermarker} refuse
 * d'afficher la copie (valeur prudente : jamais de copie sans filigrane). Les tests utilisent
 * {@link FakeWatermarker}.
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';

/** Texte du filigrane. */
export function watermarkText(user: string, date: string): string {
  return `Copie à usage interne de pharmacovigilance — Biomed — ${user} — ${date}`;
}

/** Apposition du filigrane sur chaque page d'un PDF. */
export interface M3Watermarker {
  stamp(pdf: Uint8Array, text: string): Promise<{ bytes: Uint8Array; pages: number }>;
}

/** Moteur absent : refus d'afficher (jamais de copie sans filigrane). */
export class RefusingWatermarker implements M3Watermarker {
  async stamp(): Promise<never> {
    throw new BiovigilError('INVALID_STATE', 'm3.errors.watermark_unavailable');
  }
}

/**
 * Doublure : compte les pages (`/Type /Page`) et ajoute après chaque page un commentaire PDF
 * portant le filigrane (vérifiable en test).
 */
export class FakeWatermarker implements M3Watermarker {
  async stamp(pdf: Uint8Array, text: string) {
    const src = Buffer.from(pdf).toString('latin1');
    const pages = (src.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length || 1;
    const marks = Array.from({ length: pages }, (_, i) => `%WATERMARK p${i + 1}: ${text}\n`).join(
      '',
    );
    return { bytes: Buffer.concat([Buffer.from(pdf), Buffer.from(marks, 'utf8')]), pages };
  }
}
