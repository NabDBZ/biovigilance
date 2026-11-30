/**
 * Collaboration temps réel (lot M0-32) : conversion entre l'état Yjs (`document_versions.yjs_state`)
 * et le JSON TipTap du brouillon (`content_ref`), avec le schéma de l'éditeur. Le fragment Yjs
 * partagé s'appelle `default` (celui de `@tiptap/extension-collaboration`).
 *
 * @packageDocumentation
 */
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from 'y-prosemirror';
import * as Y from 'yjs';
import { getEditorSchema } from '../core/extensions.js';

/** Nom du fragment partagé. */
export const COLLAB_FIELD = 'default';

/** Nom d'un document collaboratif : `document_version:<id>`. */
export function collabDocumentName(versionId: string): string {
  return `document_version:${versionId}`;
}

/** Identifiant de version d'un nom de document collaboratif (sinon `undefined`). */
export function versionIdOfCollabName(name: string): string | undefined {
  const m = /^document_version:([0-9a-f-]{36})$/i.exec(name);
  return m?.[1];
}

/** État Yjs (mise à jour encodée) d'un contenu TipTap. */
export function yStateFromJson(json: unknown): Uint8Array {
  const doc = prosemirrorJSONToYDoc(getEditorSchema(), json, COLLAB_FIELD);
  return Y.encodeStateAsUpdate(doc);
}

/** Applique un état Yjs à un document Yjs. */
export function applyYState(doc: Y.Doc, state: Uint8Array): void {
  Y.applyUpdate(doc, state);
}

/** Contenu TipTap d'un document Yjs. */
export function jsonFromYDoc(doc: Y.Doc): Record<string, unknown> {
  return yDocToProsemirrorJSON(doc, COLLAB_FIELD) as Record<string, unknown>;
}

export { Y };
