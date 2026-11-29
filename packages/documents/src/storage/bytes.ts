/**
 * Outils d'octets du stockage objet : lecture bornée d'un flux, empreinte SHA-256, flux web.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { BiovigilError } from '@biovigil/contracts';

/** Empreinte SHA-256 hexadécimale (64 caractères minuscules). */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Empreinte SHA-256 en base64 (en-tête `x-amz-checksum-sha256`). */
export function sha256Base64(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('base64');
}

/**
 * Lit entièrement des octets ou un flux web, en refusant tout dépassement de `maxBytes`
 * (`VALIDATION`, `errors.storage.too_large`) avant d'avoir tout chargé en mémoire.
 */
export async function readAllBounded(
  input: Uint8Array | ReadableStream,
  maxBytes: number,
): Promise<Uint8Array> {
  const tooLarge = () => new BiovigilError('VALIDATION', 'errors.storage.too_large', { maxBytes });
  if (input instanceof Uint8Array) {
    if (input.byteLength > maxBytes) throw tooLarge();
    return new Uint8Array(input);
  }
  const reader = (input as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/** Flux web d'un tampon (copie : l'appelant ne peut pas modifier le contenu stocké). */
export function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  const copy = new Uint8Array(bytes);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(copy);
      controller.close();
    },
  });
}
