/**
 * Récupération du package ICH E2B(R3) (XSD Appendix I(C), listes de codes I(F), instances de
 * référence I(D), exemples I(E)) et gel de ses sommes SHA-256 dans `ich-package/manifest.json`.
 *
 * Usage :
 *   node scripts/fetch-ich-package.ts --url <URL du ZIP officiel> --version 1.11
 *   node scripts/fetch-ich-package.ts --verify
 *
 * Source officielle : https://admin.ich.org/page/e2br3-individual-case-safety-report-icsr-specification-and-related-files
 * (l'URL exacte du ZIP se lit sur cette page ; elle n'est pas devinée ici). Le ZIP est extrait dans
 * `schemas/ich/<version>/` et chaque fichier extrait est inscrit au manifeste avec sa somme.
 * Avant d'ajouter les fichiers au dépôt, vérifier les conditions d'utilisation de l'ICH et
 * renseigner `license` dans le manifeste.
 *
 * Script autonome (modules Node seulement) : exécutable sans compilation par Node ≥ 22.18.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface ManifestFile {
  path: string;
  sha256: string;
}
interface Manifest {
  packageVersion: string | null;
  sourcePage: string;
  zipUrl: string | null;
  zipSha256: string | null;
  retrievedAt: string | null;
  license: string | null;
  status: 'not-fetched' | 'fetched';
  files: ManifestFile[];
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(root, 'ich-package', 'manifest.json');

const sha256 = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function readManifest(): Manifest {
  return JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
}

function verify(): number {
  const m = readManifest();
  if (m.status !== 'fetched') {
    console.warn('Package ICH non récupéré (status = not-fetched) : rien à vérifier.');
    return 0;
  }
  let failures = 0;
  for (const f of m.files) {
    const actual = sha256(readFileSync(join(root, f.path)));
    if (actual !== f.sha256) {
      console.error(`Somme invalide : ${f.path}`);
      failures++;
    }
  }
  console.warn(`${m.files.length - failures}/${m.files.length} fichiers conformes au manifeste.`);
  return failures === 0 ? 0 : 1;
}

async function fetchPackage(url: string, version: string): Promise<number> {
  if (!/^https:\/\/([a-z0-9-]+\.)*ich\.org\//.test(url)) {
    console.error('Seul un ZIP publié sur un domaine ich.org est accepté.');
    return 1;
  }
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`Téléchargement impossible : HTTP ${res.status}`);
    return 1;
  }
  const zip = Buffer.from(await res.arrayBuffer());
  const target = join(root, 'schemas', 'ich', version);
  mkdirSync(target, { recursive: true });
  const zipPath = join(target, '..', `e2b-r3-package-${version}.zip`);
  writeFileSync(zipPath, zip);
  execFileSync('unzip', ['-o', '-q', zipPath, '-d', target]);
  const files = walk(target)
    .map((p) => ({ path: relative(root, p), sha256: sha256(readFileSync(p)) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const previous = readManifest();
  const manifest: Manifest = {
    ...previous,
    packageVersion: version,
    zipUrl: url,
    zipSha256: sha256(zip),
    retrievedAt: new Date().toISOString(),
    status: 'fetched',
    files,
  };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.warn(
    `${files.length} fichiers extraits dans ${relative(root, target)} ; manifeste mis à jour.`,
  );
  return 0;
}

const url = arg('url');
const version = arg('version');
if (process.argv.includes('--verify')) {
  process.exitCode = verify();
} else if (url && version) {
  process.exitCode = await fetchPackage(url, version);
} else {
  console.error('Usage : --url <zip> --version <x.y> | --verify');
  process.exitCode = 2;
}
