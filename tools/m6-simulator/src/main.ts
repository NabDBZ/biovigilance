#!/usr/bin/env node
/**
 * Lancement autonome du simulateur (CI, INT-01) : boucle locale seulement.
 *
 * Variables : `M6_SIM_PORT` (défaut 4080), `M6_SIM_INBOUND_URL` (récepteur AS2 de BioVigil,
 * boucle locale), `M6_SIM_PARTNER_CERT` (certificat PEM de BioVigil, obligatoire),
 * `M6_SIM_CERT_DIR` (dossier où écrire l'identité de test générée du simulateur, défaut
 * `.m6-sim`). Aucune URL réelle n'est acceptée.
 *
 * @packageDocumentation
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateTestIdentity } from '@biovigil/gateway';
import { startM6Simulator } from './simulator.js';

const partnerPath = process.env.M6_SIM_PARTNER_CERT;
if (!partnerPath) {
  process.stderr.write('M6_SIM_PARTNER_CERT (certificat PEM de BioVigil) est obligatoire.\n');
  process.exit(2);
}
const dir = process.env.M6_SIM_CERT_DIR ?? '.m6-sim';
mkdirSync(dir, { recursive: true });
const identity = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');
writeFileSync(join(dir, 'simulator.cert.pem'), identity.certPem);

const sim = await startM6Simulator({
  port: Number(process.env.M6_SIM_PORT ?? 4080),
  identity,
  partnerCertPem: readFileSync(partnerPath, 'utf8'),
  ...(process.env.M6_SIM_INBOUND_URL ? { inboundUrl: process.env.M6_SIM_INBOUND_URL } : {}),
});
process.stdout.write(
  `Simulateur M6 : ${sim.fdaUrl} ${sim.cvpUrl} (certificat : ${dir}/simulator.cert.pem)\n`,
);
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, () => {
    void sim.close().then(() => process.exit(0));
  });
}
