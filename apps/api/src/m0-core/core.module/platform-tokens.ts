/**
 * Jetons globaux du socle pour les modules métier (décision 2026-11-29b) : tous les
 * `CORE_SERVICE_TOKENS` disponibles (signatures, échéances, tâches, PII, transactions, horloge,
 * documents, référentiels) et le fournisseur de jours fériés `CORE_HOLIDAYS_TOKEN`. Les modules
 * métier les injectent ; aucun ne construit lui-même un service du socle.
 *
 * Le module est global et ré-exporte les modules Nest du socle qui détiennent ces services (une
 * seule instance : Nest déduplique un module dynamique importé à plusieurs endroits).
 *
 * @packageDocumentation
 */
import { Global, Module, type DynamicModule, type Provider } from '@nestjs/common';
import {
  CORE_SERVICE_TOKENS,
  type Clock,
  type DeadlineService,
  type HolidayProvider,
  type ModuleCode,
  type ObjectStore,
  type BiovigilModuleManifest,
  type SettingsService,
  type SearchRecordService,
  type PiiCrypto,
  type RequestContext,
  type TxRequestContext,
} from '@biovigil/contracts';
import { BiovigilError } from '@biovigil/contracts';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import type { PrismaClient } from '@prisma/client';

/** Jours fériés approuvés (`holiday_calendar_days`), chargés au démarrage (`HolidayProvider`). */
export const CORE_HOLIDAYS_TOKEN = 'biovigil:HolidayProvider';

/** Exécuteur de transactions publié sous `CORE_SERVICE_TOKENS.transactions`. */
export interface CoreTransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
}

/** Entrées du module. */
export interface PlatformTokensOptions {
  db: PrismaClient;
  transactions: CoreTransactionRunner;
  pii?: PiiCrypto;
  /** Trace des recherches (`CORE_SERVICE_TOKENS.searchRecords`). */
  searchRecords?: SearchRecordService;
  /** Stockage objet WORM (`CORE_SERVICE_TOKENS.storage`). */
  storage?: ObjectStore;
  /** Service des échéances (vue par module : `forModule(m)`, INT-03). */
  deadlines?: { forModule(module: ModuleCode): DeadlineService };
  /** Jeton Nest de l'`EsignService` (module des signatures, non global). */
  esignToken?: string;
  /** Jeton Nest du `DocumentService` de l'API. */
  documentsToken?: string;
  /** Modules du socle à ré-exporter (signatures, tâches, référentiels). */
  reexport: DynamicModule[];
  now?: () => Date;
  /** Réglages déjà fournis par le socle ; à défaut, valeurs prudentes des manifestes. */
  settings?: SettingsService;
  manifests?: readonly BiovigilModuleManifest[];
}

/**
 * Réglages en lecture seule tant que le service de configuration n'est pas livré : chaque
 * indicateur vaut sa **valeur prudente** déclarée au manifeste (INT-15) ; aucun changement.
 */
export function prudentSettings(manifests: readonly BiovigilModuleManifest[]): SettingsService {
  const defaults = new Map<string, unknown>();
  for (const m of manifests)
    for (const f of m.featureFlags ?? []) defaults.set(f.key, f.prudentDefault);
  return {
    async get() {
      throw new BiovigilError('NOT_FOUND', 'errors.settings.not_configured');
    },
    async flag(key: string) {
      return defaults.get(key) === true;
    },
    async value(key: string) {
      return (defaults.get(key) ?? null) as never;
    },
    async proposeChange() {
      throw new BiovigilError('INVALID_STATE', 'errors.settings.not_configured');
    },
  } as SettingsService;
}

/** Charge les jours fériés approuvés. */
export async function loadHolidayProvider(db: PrismaClient): Promise<HolidayProvider> {
  const rows = await db.holidayCalendarDay.findMany({
    select: { calendar: true, date: true, approvedBy: true },
  });
  return new InMemoryHolidayProvider(
    rows.map((r) => ({
      calendar: r.calendar as never,
      date: r.date.toISOString().slice(0, 10) as never,
      ...(r.approvedBy ? { approvedBy: r.approvedBy } : {}),
    })),
  );
}

/** Module global des jetons du socle. */
@Global()
@Module({})
export class PlatformTokensModule {
  static forRoot(options: PlatformTokensOptions): DynamicModule {
    const clock: Clock = { now: options.now ?? (() => new Date()) };
    const providers: Provider[] = [
      { provide: CORE_SERVICE_TOKENS.transactions, useValue: options.transactions },
      { provide: CORE_SERVICE_TOKENS.clock, useValue: clock },
      ...(options.settings
        ? []
        : [
            {
              provide: CORE_SERVICE_TOKENS.settings,
              useValue: prudentSettings(options.manifests ?? []),
            },
          ]),
      { provide: CORE_HOLIDAYS_TOKEN, useFactory: () => loadHolidayProvider(options.db) },
      ...(options.pii ? [{ provide: CORE_SERVICE_TOKENS.pii, useValue: options.pii }] : []),
      ...(options.searchRecords
        ? [{ provide: CORE_SERVICE_TOKENS.searchRecords, useValue: options.searchRecords }]
        : []),
      ...(options.storage
        ? [{ provide: CORE_SERVICE_TOKENS.storage, useValue: options.storage }]
        : []),
      ...(options.deadlines
        ? [{ provide: CORE_SERVICE_TOKENS.deadlines, useValue: options.deadlines }]
        : []),
      ...(options.esignToken
        ? [{ provide: CORE_SERVICE_TOKENS.esign, useExisting: options.esignToken }]
        : []),
      ...(options.documentsToken
        ? [{ provide: CORE_SERVICE_TOKENS.documents, useExisting: options.documentsToken }]
        : []),
    ];
    return {
      module: PlatformTokensModule,
      imports: options.reexport,
      providers,
      exports: [...providers.map((p) => (p as { provide: string }).provide), ...options.reexport],
    };
  }
}
