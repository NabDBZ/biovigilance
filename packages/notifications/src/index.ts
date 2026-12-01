/**
 * `@biovigil/notifications` — notifications de BioVigil (M0 §7.1.10 ; lot M0-47) :
 * notifications internes en base, canal courriel derrière une interface et désactivé par défaut
 * (`notifications.email_enabled = false`, QO-52), gabarits i18n FR/EN à paramètres sûrs
 * (`SafeParam`), préférences, résumé quotidien, pont des rappels et escalades d'échéances.
 * Les contrôleurs REST sont dans le sous-chemin `@biovigil/notifications/nest`.
 *
 * @packageDocumentation
 */
export * from './templates.js';
export * from './render.js';
export * from './email.js';
export * from './service.js';
export * from './dispatcher.js';
export * from './deadline-bridge.js';
export * from './runner.js';
