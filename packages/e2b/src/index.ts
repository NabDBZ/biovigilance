/**
 * @biovigil/e2b — ICH E2B(R3) et repli E2B(R2) pour M1 (cas individuels).
 * Paquet autonome : il ne dépend d'aucun contrat M0.
 */
export * from './model/index.js';
export * from './codelists/index.js';
export * from './time.js';
export { el, toXml, escapeXml, type XmlElement, type XmlNode } from './xml/builder.js';
export { parseXml, XmlParseError } from './xml/parser.js';
export { HL7_MAPPING_STATUS } from './r3/hl7.js';
export { serializeR3 } from './r3/serializer/index.js';
export * from './validation/index.js';
