/**
 * Contrôles d'un événement à la publication et à l'abonnement (registre 04 §3.2) :
 * inscription au registre §3.3, préfixe appartenant au module émetteur, charge utile stricte
 * sans PII ni type ouvert, nom de consommateur `<module>.<usage>`, consommateur déclaré au
 * registre **et** dans son manifeste (« déclaration des deux côtés »).
 *
 * Les erreurs ne portent que des noms, des codes et des chemins : jamais une valeur de charge
 * utile (elle pourrait contenir une PII).
 *
 * @packageDocumentation
 */
import type { ZodTypeAny } from 'zod';
import {
  BiovigilError,
  eventSubscriptionDefSchema,
  findRegisteredEvent,
  inspectEventPayloadSchema,
  moduleOfEventName,
  type BiovigilModuleManifest,
  type EventDef,
  type EventRegistryEntry,
  type ModuleCode,
} from '@biovigil/contracts';

/** Vérifie qu'un événement est inscrit au registre et émis par le module de son préfixe. */
export function assertRegisteredEvent(def: EventDef<unknown>): EventRegistryEntry {
  const registered = findRegisteredEvent(def.name);
  if (!registered) {
    throw new BiovigilError('VALIDATION', 'errors.events.unregistered', { event: def.name });
  }
  const prefixOwner = moduleOfEventName(def.name);
  if (prefixOwner !== def.owner || registered.emitter !== def.owner) {
    throw new BiovigilError('VALIDATION', 'errors.events.prefix_owner', {
      event: def.name,
      owner: def.owner,
      prefixOwner: prefixOwner ?? null,
    });
  }
  const issues = inspectEventPayloadSchema(def.payload as unknown as ZodTypeAny);
  if (issues.length > 0) {
    throw new BiovigilError('VALIDATION', 'errors.events.payload_schema', {
      event: def.name,
      paths: issues.map((i) => `${i.path}:${i.problem}`),
    });
  }
  return registered;
}

/** Index des manifestes par module. */
export class ManifestIndex {
  private readonly byModule = new Map<ModuleCode, BiovigilModuleManifest>();

  constructor(manifests: readonly BiovigilModuleManifest[]) {
    for (const m of manifests) {
      if (this.byModule.has(m.module)) {
        throw new BiovigilError('CONFLICT', 'errors.events.duplicate_manifest', {
          module: m.module,
        });
      }
      this.byModule.set(m.module, m);
    }
  }

  get(module: ModuleCode): BiovigilModuleManifest | undefined {
    return this.byModule.get(module);
  }

  /** Consommateurs déclarés (manifestes chargés) d'un événement, avec leur module. */
  subscribersOf(event: string): { consumer: string; module: ModuleCode }[] {
    const out: { consumer: string; module: ModuleCode }[] = [];
    for (const m of this.byModule.values()) {
      for (const s of m.subscriptions ?? []) {
        if (s.event === event) out.push({ consumer: s.consumer, module: m.module });
      }
    }
    return out;
  }

  /** Abonnement déclaré dans le manifeste du consommateur. */
  declaresSubscription(consumer: string, event: string): boolean {
    const module = consumer.split('.')[0] as ModuleCode;
    return (
      this.get(module)?.subscriptions?.some((s) => s.consumer === consumer && s.event === event) ??
      false
    );
  }

  /**
   * Si le manifeste de l'émetteur est enregistré, l'événement doit figurer dans
   * `manifest.events` (sinon : aucun contrôle, l'émetteur n'est pas encore chargé).
   */
  emitterDeclares(def: EventDef<unknown>): boolean {
    const manifest = this.get(def.owner);
    if (!manifest) return true;
    return manifest.events.some(
      (e) => e.name === def.name && e.schemaVersion === def.schemaVersion,
    );
  }
}

/** Contrôles d'un abonnement ; retourne le module consommateur. */
export function assertSubscribable(
  consumer: string,
  def: EventDef<unknown>,
  manifests: ManifestIndex,
): ModuleCode {
  const parsed = eventSubscriptionDefSchema.safeParse({ consumer, event: def.name });
  if (!parsed.success) {
    throw new BiovigilError('VALIDATION', 'errors.events.consumer_name', { consumer });
  }
  const registered = assertRegisteredEvent(def);
  const consumerModule = consumer.split('.')[0] as ModuleCode;
  if (registered.emitter === consumerModule) {
    throw new BiovigilError('VALIDATION', 'errors.events.self_subscription', {
      consumer,
      event: def.name,
    });
  }
  if (
    ![...registered.declaredConsumers, ...registered.announcedConsumers].includes(consumerModule)
  ) {
    throw new BiovigilError('VALIDATION', 'errors.events.undeclared_consumer', {
      consumer,
      event: def.name,
    });
  }
  if (!manifests.declaresSubscription(consumer, def.name)) {
    throw new BiovigilError('VALIDATION', 'errors.events.subscription_not_in_manifest', {
      consumer,
      event: def.name,
    });
  }
  return consumerModule;
}
