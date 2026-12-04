/**
 * Attribut `sectionId` des titres et paragraphes (IA-01 §2, lot L1) : identifiant **stable** d'une
 * section d'un gabarit (ex. `asr.6.5` du gabarit `TPL-M2-ASR-HC`), conservé par l'éditeur et
 * rendu en HTML (`data-section-id`). Le pipeline de rédaction assistée cible une section par cet
 * identifiant, jamais par son titre traduit. Sans effet sur le rendu DOCX.
 *
 * @packageDocumentation
 */
import { Extension } from '@tiptap/core';

/** Format d'un identifiant de section (`asr.6.5`, `asr.appendix.7`…). */
export const SECTION_ID_PATTERN = /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)*$/;

/** Attribut global `sectionId` sur `heading` et `paragraph`. */
export const SectionId = Extension.create({
  name: 'sectionId',

  addGlobalAttributes() {
    return [
      {
        types: ['heading', 'paragraph'],
        attributes: {
          sectionId: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const v = element.getAttribute('data-section-id');
              return v && SECTION_ID_PATTERN.test(v) ? v : null;
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const v = attributes['sectionId'];
              return typeof v === 'string' && SECTION_ID_PATTERN.test(v)
                ? { 'data-section-id': v }
                : {};
            },
          },
        },
      },
    ];
  },
});
