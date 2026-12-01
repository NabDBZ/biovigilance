/**
 * Fixture de la suite de tests de contrat de plateforme : chaque implémentation (simulacres en
 * mémoire, implémentations réelles de la vague 1) fournit ses services et quelques capacités de
 * test, puis exécute `describePlatformContract(nom, fabrique)`.
 *
 * @packageDocumentation
 */
import {
  isBiovigilError,
  type AuditService,
  type AuthzService,
  type BiovigilErrorCode,
  type DataTransferAuthorizationInput,
  type EventBus,
  type ModuleCode,
  type ObjectStore,
  type PiiCrypto,
  type ReferentialService,
  type RequestContext,
  type RoleCode,
  type SettingsService,
  type TransferGuard,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';

/** Services et capacités exigés par la suite de contrat de plateforme. */
export interface PlatformContractFixture {
  audit: AuditService;
  events: EventBus;
  authz: AuthzService;
  storage: ObjectStore;
  pii: PiiCrypto;
  transferGuard: TransferGuard;
  settings: SettingsService;
  referentials: ReferentialService;
  /** Contexte d'un utilisateur qui porte ces rôles (permissions issues des rôles). */
  context(roles: RoleCode[]): RequestContext;
  /** Exécute `fn` dans une transaction (annulée si `fn` lève une erreur). */
  transaction<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Livre les événements validés aux abonnés (outbox → consommateurs). */
  deliverEvents(): Promise<void>;
  /** Type d'entité réglementée connu de l'implémentation, avec un chemin PII (ex. `patient.initials`). */
  regulatedEntity: { module: ModuleCode; type: string; piiPath: string };
  /** Altère l'événement d'audit `seq` (la base réelle l'interdit : capacité de test). */
  tamperAudit(seq: bigint): Promise<void>;
  /** Organisations de référence : une au Québec, une hors Québec. */
  organizations: { inQuebec: UUID; outsideQuebec: UUID };
  /** Enregistre une autorisation de communication hors Québec (EFVP + entente). */
  authorizeTransfer(ctx: RequestContext, input: DataTransferAuthorizationInput): Promise<void>;
  /** Tente de remplacer le contenu d'un objet stocké (contrôle WORM). */
  overwriteObject(ctx: RequestContext, fileId: UUID, bytes: Uint8Array): Promise<unknown>;
  /** Instant courant de l'horloge de l'implémentation. */
  now(): Date;
  /** Avance l'horloge de l'implémentation. */
  advanceClock(ms: number): void;
  /** DIN d'une teneur existante dans les données de référence synthétiques. */
  knownDin: string;
}

/** Fabrique de fixture (appelée avant chaque test : isolation). */
export type PlatformFixtureFactory = () =>
  | PlatformContractFixture
  | Promise<PlatformContractFixture>;

/** Attend une `BiovigilError` du code donné ; retourne l'erreur. */
export async function expectBiovigilError(
  run: Promise<unknown> | (() => unknown),
  code: BiovigilErrorCode,
): Promise<Error> {
  try {
    await (typeof run === 'function' ? run() : run);
  } catch (error) {
    if (!isBiovigilError(error)) {
      throw new Error(`BiovigilError ${code} attendue, autre erreur reçue : ${String(error)}`);
    }
    if (error.code !== code) throw new Error(`BiovigilError ${code} attendue, ${error.code} reçue`);
    return error;
  }
  throw new Error(`BiovigilError ${code} attendue, aucune erreur`);
}

/** Attend un rejet quelconque. */
export async function expectRejection(run: Promise<unknown> | (() => unknown)): Promise<unknown> {
  try {
    await (typeof run === 'function' ? run() : run);
  } catch (error) {
    return error;
  }
  throw new Error('rejet attendu, aucune erreur');
}

/** Sérialise une erreur (message, détails) pour vérifier l'absence d'une valeur « canari ». */
export function errorText(error: unknown): string {
  if (error instanceof Error) {
    const details = (error as { details?: unknown }).details;
    return `${error.message} ${JSON.stringify(details ?? null)}`;
  }
  return String(error);
}

/** UUID synthétique déterministe (v7, variante RFC). */
export function syntheticUuid(n: number): UUID {
  return `0190b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;
}
