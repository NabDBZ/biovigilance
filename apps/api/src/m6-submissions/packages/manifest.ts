/**
 * Manifeste canonique d'un paquet (§10 « Manifeste de paquet ») et contrôle d'intégrité avant
 * l'envoi (REQ-M6-037) : le SHA-256 du manifeste canonique est scellé dans
 * `M6SubmissionPackage.manifestSha256` à la signature ; avant toute mise en file ou tout envoi,
 * le manifeste est recalculé depuis la base et la charge utile est relue dans le stockage WORM
 * et comparée à `archiveSha256`.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import { canonicalJson, readAll, sha256Hex, type M6Platform } from '../common/platform.js';
import type { PackageFileRow, PackageRow } from '../store/model.js';

/** Version du format de manifeste. */
export const M6_MANIFEST_FORMAT = 'biovigil-m6-manifest/1';

/** Manifeste canonique (sans PII : chemins, tailles, condensés). */
export function buildManifest(pkg: PackageRow, files: readonly PackageFileRow[]) {
  return {
    format: M6_MANIFEST_FORMAT,
    packageId: pkg.id,
    submissionId: pkg.submissionId,
    packageVersion: pkg.packageVersion,
    topLevelFolder: pkg.topLevelFolder ?? null,
    archiveSha256: pkg.archiveSha256 ?? null,
    files: [...files]
      .sort((a, b) => (a.relativePath < b.relativePath ? -1 : 1))
      .map((f) => ({
        path: f.relativePath,
        bytes: f.bytes,
        sha256: f.sha256,
        md5: f.md5,
        mime: f.mime,
      })),
  };
}

/** SHA-256 du manifeste canonique. */
export function manifestSha256(pkg: PackageRow, files: readonly PackageFileRow[]): string {
  return sha256Hex(canonicalJson(buildManifest(pkg, files)));
}

/** Référence de la charge utile transmise (archive `.tar.gz`, ou XML E2B pour Canada Vigilance). */
export function payloadRef(pkg: PackageRow, files: readonly PackageFileRow[]): string | undefined {
  return pkg.tarGzRef ?? (files.length === 1 ? files[0]?.fileRef : undefined);
}

/** Résultat du contrôle d'intégrité. */
export type IntegrityResult = { ok: true; payload: Buffer } | { ok: false; code: string };

/** Contrôle d'intégrité d'un paquet signé (REQ-M6-037). */
export async function verifyPackageIntegrity(
  p: M6Platform,
  ctx: RequestContext,
  pkg: PackageRow,
  files: readonly PackageFileRow[],
): Promise<IntegrityResult> {
  if (!pkg.manifestSha256 || manifestSha256(pkg, files) !== pkg.manifestSha256) {
    return { ok: false, code: 'MANIFEST_MISMATCH' };
  }
  const ref = payloadRef(pkg, files);
  if (!ref || !pkg.archiveSha256) return { ok: false, code: 'PAYLOAD_MISSING' };
  const stored = await p.storage.get(ctx, ref as never);
  const payload = await readAll(stored.stream);
  if (sha256Hex(payload) !== pkg.archiveSha256) return { ok: false, code: 'HASH_MISMATCH' };
  return { ok: true, payload };
}
