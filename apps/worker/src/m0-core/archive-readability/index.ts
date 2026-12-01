/**
 * Vérification annuelle de la lisibilité des archives (lot M0-52 ; REQ-M0-046 ; règle
 * `CORE_ARCHIVE_READABILITY_CHECK`) : un échantillon de PDF/A signés depuis plus de 12 mois est
 * rouvert, revalidé (profil PDF/A) et comparé à son hachage d'origine ; le rapport est remis à
 * l'AQ pour signature. Un échec d'intégrité est un incident technique (REQ-M0-051).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';

/** Archive candidate. */
export interface ArchiveSample {
  id: string;
  signedAt: Date;
  sha256: string;
  read: () => Promise<Uint8Array>;
}

/** Résultat de la revalidation d'un PDF/A. */
export interface PdfAVerdict {
  ok: boolean;
  problems: string[];
}

/** Résultat par archive (aucune PII : identifiants et hachages seulement). */
export interface ArchiveCheckResult {
  id: string;
  readable: boolean;
  hashMatches: boolean;
  pdfaValid: boolean;
  problems: string[];
}

/** Rapport de la vérification. */
export interface ArchiveReadabilityReport {
  rule: 'CORE_ARCHIVE_READABILITY_CHECK';
  at: string;
  eligible: number;
  sampled: number;
  results: ArchiveCheckResult[];
  passed: boolean;
}

/** Sélection déterministe : plus de 12 mois, puis `size` archives réparties sur la liste. */
export function selectSample(
  archives: readonly ArchiveSample[],
  now: Date,
  size: number,
): ArchiveSample[] {
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() - 1);
  const eligible = archives
    .filter((a) => a.signedAt.getTime() <= limit.getTime())
    .sort((a, b) => a.id.localeCompare(b.id));
  if (eligible.length <= size) return eligible;
  const step = eligible.length / size;
  return Array.from({ length: size }, (_, i) => Math.floor(i * step)).flatMap((i) => {
    const a = eligible[i];
    return a ? [a] : [];
  });
}

/** Rouvre, revalide et compare au hachage. */
export async function runArchiveReadabilityCheck(
  archives: readonly ArchiveSample[],
  deps: {
    now: Date;
    sampleSize?: number;
    validatePdfA: (bytes: Uint8Array) => Promise<PdfAVerdict>;
  },
): Promise<ArchiveReadabilityReport> {
  const sample = selectSample(archives, deps.now, deps.sampleSize ?? 10);
  const results: ArchiveCheckResult[] = [];
  for (const a of sample) {
    const r: ArchiveCheckResult = {
      id: a.id,
      readable: false,
      hashMatches: false,
      pdfaValid: false,
      problems: [],
    };
    try {
      const bytes = await a.read();
      r.readable = bytes.byteLength > 0;
      r.hashMatches = createHash('sha256').update(bytes).digest('hex') === a.sha256;
      if (!r.hashMatches) r.problems.push('hash_mismatch');
      const v = await deps.validatePdfA(bytes);
      r.pdfaValid = v.ok;
      r.problems.push(...v.problems);
    } catch {
      r.problems.push('unreadable');
    }
    results.push(r);
  }
  return {
    rule: 'CORE_ARCHIVE_READABILITY_CHECK',
    at: deps.now.toISOString(),
    eligible: archives.filter((a) => selectSample([a], deps.now, 1).length > 0).length,
    sampled: sample.length,
    results,
    passed: results.every((r) => r.readable && r.hashMatches && r.pdfaValid),
  };
}
