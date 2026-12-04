'use client';

/**
 * Accès aux écrans de l'assistant hors rapport (page de démonstration du lot L6) : session
 * ouverte, permission `m2.ai_draft.read` et flag `m2.ai.asr_drafting.enabled` exposé au client
 * (`/me.flags`). Valeur prudente : sans flag connu du client, rien n'est montré.
 */
import { AI_ASR_DRAFTING_FLAG, AI_DRAFT_READ_PERMISSION } from '@biovigil/contracts/ai';
import { Callout } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useSession } from '../../../../(core)/_shell/session';
import { Loading } from '../common';

/** Rend ses enfants seulement si l'assistant est activé et permis pour l'utilisateur. */
export function AiAccessGate({ children }: { children: ReactNode }) {
  const t = useTranslations('m2.ai_review');
  const { state } = useSession();
  if (state.status === 'loading') return <Loading />;
  const allowed =
    state.status === 'ready' &&
    state.permissions.has(AI_DRAFT_READ_PERMISSION) &&
    state.me.flags[AI_ASR_DRAFTING_FLAG] === true;
  if (!allowed) {
    return (
      <Callout tone="info" role="status" title={t('unavailable')} data-testid="ai-unavailable" />
    );
  }
  return <>{children}</>;
}
