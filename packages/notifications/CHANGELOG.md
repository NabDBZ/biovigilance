# Changelog — @biovigil/notifications

Versionnement sémantique ; propriété de M0.

## 0.1.0 — M0-47 Service de notifications (2026-11-29)

- `PrismaNotificationService` (implémente `NotificationService`) : `notify` (gabarit enregistré, `forModule(m)` limité aux gabarits du module, paramètres `SafeParam` exactement conformes au gabarit, clés i18n existantes en FR et en EN, aucun texte libre ; destinataires `userId`, `role`, `oncall` résolus en utilisateurs actifs), `notifyResolved` (pont), `inbox` rendue dans la langue de l'acteur, `markRead` limité à ses propres notifications, `preferences` / `setPreferences` (courriel oui/non, immédiat ou résumé quotidien).
- Canal courriel derrière `EmailTransport` (`DisabledEmailTransport`, `InMemoryEmailTransport`) et **désactivé par défaut** : aucune notification courriel n'est créée ni envoyée tant que `notifications.email_enabled` n'est pas approuvé (QO-52). `EmailDispatcher` : envoi immédiat et résumé quotidien, texte du gabarit + lien vers la boîte de réception seulement, échec consigné par code.
- Gabarits de M0 (`core.deadline_reminder`, `core.deadline_escalated`, `core.daily_digest`) et `NotificationTemplateRegistry` (gabarits des manifestes ; code, module, canaux, types et clés i18n contrôlés). Messages FR/EN dans `@biovigil/i18n` (`core.notifications.*`).
- `NotificationDeadlineDispatcher` : rappels et escalades du travailleur d'échéances notifiés dans la transaction du rappel (titre de la règle par sa clé i18n, repli `core.notifications.rule_untitled`).
- `NotificationRunner` : tâches BullMQ (envoi immédiat chaque minute, résumé quotidien à 08:00 America/Toronto).
- Sous-chemin `@biovigil/notifications/nest` : `NotificationsHttpModule` (`GET /notifications`, `POST /notifications/read`, `GET/PUT /notification-preferences`), à monter dans `apps/api` (M0-09).
- Tests contre PostgreSQL et Redis : texte libre refusé, courriel sans PII (canari), préférences, résumé, pont des échéances (REQ-M0-060, REQ-M0-063).
