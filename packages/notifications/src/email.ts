/**
 * Canal courriel **derrière une interface** (QO-52 : Graph ou SMTP non tranché ; résidence des
 * données d'Exchange Online à confirmer). Le canal est **désactivé par défaut** : le flag
 * `notifications.email_enabled` vaut `false` tant qu'il n'est pas approuvé (QO-52 ;
 * `01_architecture.md` §8, point 5). L'adaptateur Graph ou SMTP sera ajouté quand la question
 * sera tranchée ; d'ici là, seules la doublure de test et l'adaptateur « désactivé » existent.
 *
 * Un courriel ne contient que le texte rendu du gabarit (paramètres sûrs) et un lien vers la
 * boîte de réception : jamais de nom, d'adresse ou de contenu d'entité (REQ-M0-060, REQ-M0-063).
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';

/** Flag du canal courriel (valeur prudente : `false`, QO-52). */
export const EMAIL_ENABLED_FLAG = 'notifications.email_enabled';

/** Courriel sortant. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Adaptateur d'envoi (Graph ou SMTP, QO-52). */
export interface EmailTransport {
  send(message: EmailMessage): Promise<{ messageId?: string }>;
}

/** Adaptateur « désactivé » : tout envoi est refusé. */
export class DisabledEmailTransport implements EmailTransport {
  async send(): Promise<never> {
    throw new BiovigilError('INVALID_STATE', 'errors.notifications.email_transport_disabled');
  }
}

/** Doublure de test : garde les courriels en mémoire. */
export class InMemoryEmailTransport implements EmailTransport {
  readonly sent: EmailMessage[] = [];
  /** Échecs simulés (adresses). */
  readonly failFor = new Set<string>();

  async send(message: EmailMessage): Promise<{ messageId: string }> {
    if (this.failFor.has(message.to)) throw new Error('échec simulé');
    this.sent.push(message);
    return { messageId: `mem-${this.sent.length}` };
  }
}
