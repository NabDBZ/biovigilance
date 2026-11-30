/**
 * Options du module M6. Le **bac à sable** relie M6 au simulateur local (`tools/m6-simulator`)
 * pour le développement, les tests et la démonstration INT-01 : il n'est jamais une
 * transmission réelle (les points de terminaison sont contrôlés par `assertSandboxEndpoint` :
 * boucle locale seulement) et il est refusé en production.
 *
 * @packageDocumentation
 */
import type { SubmissionChannel } from '@biovigil/contracts';
import { assertSandboxEndpoint } from '@biovigil/gateway';

/** Point de terminaison AS2 du bac à sable (simulateur local). */
export interface M6SandboxEndpoint {
  url: string;
  as2From: string;
  as2To: string;
  routingHeaders?: Readonly<Record<string, string>>;
}

/** Options du module M6. */
export interface M6ModuleOptions {
  /** Organisation de Biomed (profil de l'entreprise, `M6_ORGANIZATION_ID`). */
  organizationId?: string;
  /** XML REP : `software_version` acceptées (I11) et éléments supplémentaires à lire. */
  /** Non-eCTD : liste paramétrée des extensions permises (A08, vide par défaut). */
  nonEctd?: { allowedExtensions?: readonly string[] };
  rep?: {
    acceptedVersions?: readonly string[];
    fieldMap?: { regulatoryActivityType?: string; transactionDescription?: string };
  };
  /** Bac à sable : désactivé par défaut. */
  sandbox?: {
    enabled: boolean;
    endpoints: Partial<Record<SubmissionChannel, M6SandboxEndpoint>>;
    /** URL du récepteur des MDN asynchrones de BioVigil (boucle locale). */
    asyncMdnUrl?: string;
  };
}

/** Valide les options (bac à sable : boucle locale seulement, jamais en production). */
export function validateM6Options(
  options: M6ModuleOptions,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): M6ModuleOptions {
  if (options.sandbox?.enabled) {
    if (nodeEnv === 'production') throw new Error('m6.sandbox.forbidden_in_production');
    for (const e of Object.values(options.sandbox.endpoints)) {
      if (e) assertSandboxEndpoint(e.url);
    }
    if (options.sandbox.asyncMdnUrl) assertSandboxEndpoint(options.sandbox.asyncMdnUrl);
  }
  return options;
}

/** Point de terminaison du bac à sable pour un canal, s'il est actif. */
export function sandboxEndpoint(
  options: M6ModuleOptions,
  channel: SubmissionChannel,
): M6SandboxEndpoint | undefined {
  if (!options.sandbox?.enabled) return undefined;
  return options.sandbox.endpoints[channel];
}
