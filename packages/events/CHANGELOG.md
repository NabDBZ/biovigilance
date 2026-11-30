# Changelog — @biovigil/events

Versionnement sémantique ; propriété de M0.

## Non publié — INT-APP (2026-11-29, demande `2026-11-29-m5-files-api.md` acceptée)

- `createQueueDriver(connection)` : pilote de files BullMQ (`queue` : `add`, `repeat`, `close` ;
  `worker` : consommateur, concurrence 1 par défaut) pour les modules métier hébergés par l'API
  (files `m5-api`, `m5-ingestion`, `m7-jobs`) ; `MemoryQueueDriver` (doublure de test).

## Non publié — INT-D2 socle (2026-11-29, décision 2026-11-29b)

- Relais unique, une file BullMQ par module consommateur (`moduleQueueName`, `<base>-<module>`) :
  `OutboxRelay.queueFor` route les abonnements locaux **et** ceux déclarés par les manifestes
  (`PrismaEventBus.routedConsumersFor`, `ManifestIndex.subscribersOf`) ; `createEventsRuntime`
  (`routeByModule`, `consumeModules`) ; `createModuleConsumers` pour un processus sans relais
  (API : modules métier) ; `EventDispatcher.skipUnknownConsumers` (consommateur déclaré, non
  implémenté : ignoré sans lettre morte). Mode historique inchangé sans `routeByModule`.

## Non publié — M0-59c (2026-11-29)

- `publish` écrit `event_outbox.actor_kind` ; l'enveloppe livrée porte `actor {kind, id}` (un événement antérieur à la colonne est livré sans acteur).

## 0.1.0 — M0-20 Bus d'événements (2026-11-29)

- `PrismaEventBus` (contrat `EventBus`, M0 §7.1.11) : `publish` valide l'événement (inscrit au registre 04 §3.3, préfixe et émetteur du module propriétaire, charge utile stricte sans PII ni type ouvert, enveloppe conforme au schéma du contrat ; erreurs sans valeur de charge utile) puis l'insère dans `event_outbox` **avec le client de la transaction métier** ; refus hors transaction ; refus d'un événement absent du manifeste de son émetteur quand celui-ci est chargé.
- `subscribe` : consommateur `<module>.<usage>`, déclaré au registre (colonnes 3 ou 4) **et** dans `manifest.subscriptions` du module consommateur ; refus de l'émetteur lui-même et des doublons ; `forModule(module)` limite la publication aux préfixes du module.
- `deliver` : idempotence par `processed_events(consumer, event_id)` (`INSERT … ON CONFLICT DO NOTHING`) dans la transaction du consommateur ; double livraison, même simultanée, traitée une seule fois ; un échec annule le marquage et les écritures du consommateur.
- `OutboxRelay` : `SELECT … FOR UPDATE SKIP LOCKED`, une tâche BullMQ par abonnement (identifiant `<eventId>__<consumer>`), marquage `published_at` et `attempts` dans la même transaction ; Redis indisponible = événement laissé en attente, tentative comptée ; livraison au moins une fois.
- `EventDispatcher` (BullMQ 5.81.5) : reprises exponentielles (`retries`, `backoffMs` de l'abonnement), file des lettres mortes avec code d'erreur seulement (jamais le message, qui pourrait contenir une PII), erreurs permanentes non reprises.
- `EventBusMetrics` (compteurs) et `outboxBacklog` (arriéré, âge du plus ancien) ; export OpenTelemetry laissé au lot M0-21.
- `createEventsRuntime` : assemblage bus + file + relais + répartiteur pour `apps/worker` ; `connectionFromUrl` (`REDIS_URL`, échec rapide hors ligne).
- Écart connu : `event_outbox` ne conserve pas la nature de l'acteur ; l'enveloppe livrée omet `actor` (demande de contrat `2026-11-28-m0-outbox-actor-kind`).
- Tests contre PostgreSQL (bases jetables `biovigil_m020_*`) et Redis local : outbox annulée avec la transaction, immuabilité d'un événement publié, panne du relais puis reprise, chute entre remise et marquage, double livraison, reprises, lettres mortes sans valeur canari dans Redis.
