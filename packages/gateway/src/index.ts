/**
 * `@biovigil/gateway` — passerelle de soumission de M6 (`M6_soumissions.md` §11).
 *
 * @packageDocumentation
 */
export * from './gate.js';
export * from './queue.js';
export * from './as2/transport.js';
export * from './as2/mime.js';
export * from './as2/smime.js';
export * from './as2/message.js';
export * from './acks/simulated.js';
export * from './acks/analyze.js';
export * from './acks/receipt.js';
export * from './certs/index.js';
export * from './as2/node-transport.js';
export * from './cvp/index.js';
export * from './assembler/index.js';
export * from './validation/finding.js';
export * from './rep/index.js';
export * from './assembler/tree.js';
export * from './validation/tree.js';
export * from './validation/nonectd/index.js';
export * from './validation/pdf/index.js';
export * from './validation/pdf/synthetic.js';
export * from './validation/ectd/index.js';
export * from './lock/index.js';
export * from './email/index.js';
export * from './portal/index.js';
export * from './fax/index.js';
