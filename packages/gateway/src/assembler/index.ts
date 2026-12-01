/**
 * Archives **déterministes** d'un paquet (sous-ensemble du lot M6-07, requis par le mode paquet
 * M6-15) : `.zip` (téléchargement, mode paquet) et `.tar.gz` (AS2, FDA Appendix B). Même entrée
 * = mêmes octets = même condensé : entrées triées, horodatages fixes (1980-01-01 pour le ZIP,
 * 0 pour le tar), aucune métadonnée d'hôte. Le dossier de premier niveau est toujours inclus
 * (REQ-M6-013) ; contrôles BioVigil avant envoi des longueurs de chemin (≤ 200) et de nom
 * (≤ 64 en non-eCTD) (REQ-M6-017 C05).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { deflateRawSync, gzipSync } from 'node:zlib';

/** Fichier d'archive (chemin relatif, dossier de premier niveau compris). */
export interface ArchiveEntry {
  path: string;
  bytes: Uint8Array;
}

/** Constat de contrôle avant envoi (code de règle, chemin ; jamais de contenu). */
export interface PackageFinding {
  ruleCode: string;
  severity: 'error' | 'warning';
  filePath: string;
  messageKey: string;
}

/** Longueur maximale d'un chemin, nom compris (REQ-M6-013, REQ-M6-017). */
export const M6_MAX_PATH_LENGTH = 200;
/** Longueur maximale d'un nom de fichier en non-eCTD (REQ-M6-017 C05). */
export const M6_MAX_FILE_NAME_LENGTH = 64;

/** Contrôles BioVigil des chemins (C05) et du dossier de premier niveau. */
export function checkPaths(
  entries: readonly ArchiveEntry[],
  topLevelFolder: string,
  format: 'ectd' | 'non_ectd',
): PackageFinding[] {
  const findings: PackageFinding[] = [];
  for (const e of entries) {
    const name = e.path.split('/').at(-1) ?? e.path;
    if (!e.path.startsWith(`${topLevelFolder}/`)) {
      findings.push({
        ruleCode: 'BV-TLF-01',
        severity: 'error',
        filePath: e.path.slice(0, 200),
        messageKey: 'm6.findings.top_level_folder',
      });
    }
    if (e.path.length > M6_MAX_PATH_LENGTH) {
      findings.push({
        ruleCode: 'NONECTD-C05',
        severity: 'error',
        filePath: e.path.slice(0, 200),
        messageKey: 'm6.findings.path_too_long',
      });
    }
    if (format === 'non_ectd' && name.length > M6_MAX_FILE_NAME_LENGTH) {
      findings.push({
        ruleCode: 'NONECTD-C05',
        severity: 'error',
        filePath: e.path.slice(0, 200),
        messageKey: 'm6.findings.file_name_too_long',
      });
    }
  }
  return findings;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (ZIP). */
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = (CRC_TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const sorted = (entries: readonly ArchiveEntry[]) =>
  [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

/** ZIP déterministe (deflate ; date DOS fixe 1980-01-01 00:00 ; noms UTF-8). */
export function buildZip(entries: readonly ArchiveEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  for (const e of sorted(entries)) {
    const name = Buffer.from(e.path, 'utf8');
    const data = Buffer.from(e.bytes);
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(useDeflate ? 8 : 0, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** Liste les entrées d'un ZIP (lecture du répertoire central ; contrôle et tests). */
export function listZip(zip: Uint8Array): { path: string; size: number; crc32: number }[] {
  const buf = Buffer.from(zip);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) return [];
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: { path: string; size: number; crc32: number }[] = [];
  for (let i = 0; i < count; i++) {
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    out.push({
      path: buf.subarray(p + 46, p + 46 + nameLen).toString('utf8'),
      size: buf.readUInt32LE(p + 24),
      crc32: buf.readUInt32LE(p + 16),
    });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

function tarHeader(path: string, size: number, type: '0' | '5'): Buffer {
  const h = Buffer.alloc(512, 0);
  let name = path;
  let prefix = '';
  if (Buffer.byteLength(name) > 100) {
    const i = path.lastIndexOf('/', 155);
    prefix = path.slice(0, i);
    name = path.slice(i + 1);
  }
  h.write(name, 0, 100, 'utf8');
  h.write(type === '5' ? '0000755\0' : '0000644\0', 100, 'ascii');
  h.write('0000000\0', 108, 'ascii');
  h.write('0000000\0', 116, 'ascii');
  h.write(`${size.toString(8).padStart(11, '0')}\0`, 124, 'ascii');
  h.write('00000000000\0', 136, 'ascii'); // mtime 0 (déterminisme)
  h.write('        ', 148, 'ascii');
  h.write(type, 156, 'ascii');
  h.write('ustar\0', 257, 'ascii');
  h.write('00', 263, 'ascii');
  h.write(prefix, 345, 155, 'utf8');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'ascii');
  return h;
}

/** `.tar.gz` déterministe (ustar, répertoires explicites, mtime 0). */
export function buildTarGz(entries: readonly ArchiveEntry[]): Buffer {
  const chunks: Buffer[] = [];
  const dirs = new Set<string>();
  for (const e of sorted(entries)) {
    const parts = e.path.split('/');
    for (let i = 1; i < parts.length; i++) {
      const d = `${parts.slice(0, i).join('/')}/`;
      if (!dirs.has(d)) {
        dirs.add(d);
        chunks.push(tarHeader(d, 0, '5'));
      }
    }
    const data = Buffer.from(e.bytes);
    chunks.push(tarHeader(e.path, data.length, '0'), data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad));
  }
  chunks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(chunks), { level: 9 });
}

/** SHA-256 et MD5 hexadécimaux d'un contenu. */
export function digests(data: Uint8Array): { sha256: string; md5: string } {
  return {
    sha256: createHash('sha256').update(data).digest('hex'),
    md5: createHash('md5').update(data).digest('hex'),
  };
}
