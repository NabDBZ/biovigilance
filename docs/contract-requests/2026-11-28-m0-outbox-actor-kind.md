# Demande de contrat — M0 : nature de l'acteur dans `event_outbox`

- **Demandeur** : M0-20 (bus d'événements), 2026-11-29.
- **Propriétaire** : M0 (`packages/db/schema/core.prisma`, lot M0-04).

## Besoin
L'enveloppe d'un événement (`EventEnvelope.actor?: { kind, id }`, M0 §7.1.11) porte la nature de l'acteur (`user`, `service`, `system`). La table `event_outbox` (M0 §5.2) ne stocke que `actor_id` : à la livraison, le bus ne peut pas reconstituer `actor.kind`. En attendant, `@biovigil/events` omet `actor` de l'enveloppe livrée (le champ est optionnel au contrat).

## Proposition
Ajouter à `EventOutbox` :

```prisma
actorKind ActorKind? @map("actor_kind") // user | service | system
```

(énumération existante ou `String` contrôlé par `CHECK`), dans une migration M0 ultérieure. Le déclencheur `biovigil_event_outbox_guard` n'a pas à changer (la colonne est figée comme les autres).

## Modules impactés
Aucun changement de contrat TypeScript ; les consommateurs recevront `actor` dans l'enveloppe une fois la colonne ajoutée. `@biovigil/events` écrira la colonne et la relira (changement local).
