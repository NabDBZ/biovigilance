/**
 * Simulateur M6 du démarrage local (FDA ESG, Santé Canada, Canada Vigilance ;
 * `@biovigil/m6-simulator`) : identités AS2 de bac à sable autosignées (BioVigil `BIOMED-SYNTH`
 * et simulateur) générées une fois dans `tools/dev/.data/as2/` (non versionné), écoute sur la
 * boucle locale seulement, accusés renvoyés au récepteur AS2 de l'API. **Aucune transmission
 * réelle** : le simulateur refuse toute URL hors boucle locale.
 *
 * @packageDocumentation
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { generateTestIdentity } from '@biovigil/gateway';
import { startM6Simulator, type M6Simulator } from '@biovigil/m6-simulator';

/** Fichiers des identités AS2 de bac à sable. */
export interface DevAs2Files {
  biovigilCert: string;
  biovigilKey: string;
  simulatorCert: string;
  simulatorKey: string;
}

/** Crée au besoin les identités AS2 de bac à sable (certificats de test autosignés). */
export function ensureAs2Identities(dataDir: string): DevAs2Files {
  const dir = path.join(dataDir, 'as2');
  const files: DevAs2Files = {
    biovigilCert: path.join(dir, 'biovigil.cert.pem'),
    biovigilKey: path.join(dir, 'biovigil.key.pem'),
    simulatorCert: path.join(dir, 'simulator.cert.pem'),
    simulatorKey: path.join(dir, 'simulator.key.pem'),
  };
  if (Object.values(files).every((f) => existsSync(f))) return files;
  mkdirSync(dir, { recursive: true });
  const biovigil = generateTestIdentity('BIOMED-SYNTH');
  const sim = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');
  writeFileSync(files.biovigilCert, biovigil.certPem);
  writeFileSync(files.biovigilKey, biovigil.keyPem, { mode: 0o600 });
  writeFileSync(files.simulatorCert, sim.certPem);
  writeFileSync(files.simulatorKey, sim.keyPem, { mode: 0o600 });
  return files;
}

/** Démarre le simulateur sur la boucle locale. */
export async function startDevSimulator(input: {
  files: DevAs2Files;
  port: number;
  apiPort: number;
}): Promise<M6Simulator> {
  return startM6Simulator({
    port: input.port,
    identity: {
      certPem: readFileSync(input.files.simulatorCert, 'utf8'),
      keyPem: readFileSync(input.files.simulatorKey, 'utf8'),
    },
    partnerCertPem: readFileSync(input.files.biovigilCert, 'utf8'),
    inboundUrl: `http://127.0.0.1:${input.apiPort}/api/v1/m6/inbound/as2`,
    delayMs: 500,
  });
}
