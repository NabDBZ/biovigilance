/**
 * Abstraction de l'arborescence d'un paquet pour les moteurs de règles (lots M6-08 à M6-10) :
 * chemins relatifs (dossier de premier niveau compris), tailles, octets éventuels, dossiers
 * déclarés (pour détecter un dossier vide).
 *
 * @packageDocumentation
 */

/** Fichier de l'arborescence. */
export interface TreeFile {
  path: string;
  size: number;
  bytes?: Uint8Array;
}

/** Arborescence d'un paquet. */
export interface PackageTree {
  topLevelFolder: string;
  files: readonly TreeFile[];
  /** Dossiers déclarés (archive importée) ; ceux sans fichier sont « vides ». */
  folders?: readonly string[];
}

/** Nom d'un chemin. */
export const baseName = (p: string): string => p.split('/').at(-1) ?? p;

/** Extension (sans le point), telle qu'écrite. */
export function extensionOf(p: string): string {
  const name = baseName(p);
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1) : '';
}

/** Dossiers déclarés sans aucun fichier dessous. */
export function emptyFolders(tree: PackageTree): string[] {
  return (tree.folders ?? []).filter((d) => {
    const prefix = d.endsWith('/') ? d : `${d}/`;
    return !tree.files.some((f) => f.path.startsWith(prefix));
  });
}
