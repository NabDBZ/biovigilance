/**
 * Chaîne d'ingestion de la documentation antérieure (lot M0-36 ; REQ-M0-036, REQ-M0-038).
 *
 * Adaptateurs externes derrière des interfaces, avec doublures (pas de Docker en
 * développement) : {@link VirusScanner} (ClamAV en production, **à confirmer**),
 * {@link TextExtractor} (Apache Tika), {@link OcrEngine} (`../ocr`). Contrôles intégrés :
 * SHA-256 de l'original, doublons, décompression **sûre** des ZIP ({@link safeUnzip} : bombe,
 * traversée de chemin, nombre d'entrées).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import { BiovigilError } from '@biovigil/contracts';

/** SHA-256 hexadécimal. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Résultat d'une analyse antivirus. */
export type ScanResult = { clean: true } | { clean: false; signature: string };

/** Antivirus (ClamAV en production). */
export interface VirusScanner {
  scan(bytes: Uint8Array, filename: string): Promise<ScanResult>;
}

/** Chaîne de test EICAR (fichier inoffensif reconnu par tous les antivirus). */
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/** Doublure : détecte la chaîne de test EICAR seulement. */
export class EicarOnlyScanner implements VirusScanner {
  async scan(bytes: Uint8Array): Promise<ScanResult> {
    const text = Buffer.from(bytes).toString('latin1');
    return text.includes(EICAR) ? { clean: false, signature: 'EICAR-Test-File' } : { clean: true };
  }
}

/** Texte et métadonnées extraits. */
export interface ExtractedText {
  text: string;
  /** Vrai si le document a une couche texte (sinon : OCR). */
  hasTextLayer: boolean;
  metadata?: Record<string, string>;
}

/** Extraction du texte (Apache Tika en production). */
export interface TextExtractor {
  extract(bytes: Uint8Array, mime: string, filename: string): Promise<ExtractedText>;
}

const TEXT_MIMES = ['text/plain', 'text/markdown', 'text/csv', 'text/html'];

/**
 * Doublure : texte brut (TXT, MD, CSV, HTML débalisé) ; PDF : texte des opérateurs `Tj` d'un PDF
 * non compressé (jeux synthétiques) ; sinon aucune couche texte.
 */
export class SimpleTextExtractor implements TextExtractor {
  async extract(bytes: Uint8Array, mime: string): Promise<ExtractedText> {
    if (TEXT_MIMES.includes(mime)) {
      let text = Buffer.from(bytes).toString('utf8');
      if (mime === 'text/html') text = text.replace(/<[^>]+>/g, ' ');
      return { text: text.trim(), hasTextLayer: true };
    }
    if (mime === 'application/pdf') {
      const raw = Buffer.from(bytes).toString('latin1');
      const parts = [...raw.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map((m) =>
        (m[1] ?? '').replace(/\\(.)/g, '$1'),
      );
      const text = parts.join(' ').trim();
      return { text, hasTextLayer: text.length > 0 };
    }
    return { text: '', hasTextLayer: false };
  }
}

/** Limites de la décompression. */
export interface UnzipLimits {
  maxEntries: number;
  maxTotalBytes: number;
  maxRatio: number;
}

/** Limites par défaut (valeurs prudentes). */
export const DEFAULT_UNZIP_LIMITS: UnzipLimits = {
  maxEntries: 2000,
  maxTotalBytes: 500 * 1024 * 1024,
  maxRatio: 100,
};

/** Entrée extraite d'une archive. */
export interface UnzippedEntry {
  path: string;
  bytes: Uint8Array;
}

/** Vrai si un chemin d'archive est sûr (relatif, sans remontée ni lecteur). */
export function isSafeArchivePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:/.test(path))
    return false;
  return !path.split(/[\\/]/).some((p) => p === '..');
}

/**
 * Décompresse un ZIP en mémoire avec contrôles : nombre d'entrées, taille totale et taux de
 * compression (bombe ZIP), chemins (traversée) — refus `VALIDATION` sinon.
 */
export async function safeUnzip(
  bytes: Uint8Array,
  limits: UnzipLimits = DEFAULT_UNZIP_LIMITS,
): Promise<UnzippedEntry[]> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new BiovigilError('VALIDATION', 'errors.import.zip_invalid');
  }
  const files = Object.values(zip.files).filter((f) => !f.dir);
  if (files.length > limits.maxEntries) {
    throw new BiovigilError('VALIDATION', 'errors.import.zip_too_many_entries');
  }
  let declared = 0;
  for (const f of files) {
    // JSZip nettoie `name` ; le nom brut (`unsafeOriginalName`) révèle une tentative de traversée.
    const original = (f as unknown as { unsafeOriginalName?: string }).unsafeOriginalName ?? f.name;
    if (!isSafeArchivePath(f.name) || !isSafeArchivePath(original)) {
      throw new BiovigilError('VALIDATION', 'errors.import.zip_path');
    }
    const size =
      (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    declared += size;
  }
  if (declared > limits.maxTotalBytes || declared > Math.max(bytes.length, 1) * limits.maxRatio) {
    throw new BiovigilError('VALIDATION', 'errors.import.zip_bomb');
  }
  const out: UnzippedEntry[] = [];
  let total = 0;
  for (const f of files) {
    const data = await f.async('uint8array');
    total += data.length;
    if (total > limits.maxTotalBytes || total > Math.max(bytes.length, 1) * limits.maxRatio) {
      throw new BiovigilError('VALIDATION', 'errors.import.zip_bomb');
    }
    out.push({ path: f.name.replace(/\\/g, '/'), bytes: data });
  }
  return out;
}

/** Type MIME d'après l'extension (repli quand le dépôt ne le donne pas). */
export function mimeOf(filename: string, fallback = 'application/octet-stream'): string {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    html: 'text/html',
    eml: 'message/rfc822',
    msg: 'application/vnd.ms-outlook',
    zip: 'application/zip',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    tif: 'image/tiff',
    tiff: 'image/tiff',
  };
  return map[ext] ?? fallback;
}
