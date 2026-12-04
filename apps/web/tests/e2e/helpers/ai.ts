import { AI_ASR_DRAFTING_FLAG } from '@biovigil/contracts/ai';
import type { Page } from '@playwright/test';

/**
 * Ouvre l'assistant de rédaction à l'utilisateur simulé (IA-01 lots L6 et L7) : la réponse de
 * `GET /api/v1/m0/me` du serveur simulé reçoit le flag `m2.ai.asr_drafting.enabled` et les
 * permissions `m2.ai_draft.*` demandées. Données synthétiques.
 */
export async function grantAiAccess(page: Page, permissions: readonly string[]): Promise<void> {
  await page.route('**/api/v1/m0/me', async (route) => {
    const response = await route.fetch();
    const me = (await response.json()) as {
      permissions: string[];
      flags: Record<string, boolean>;
    };
    await route.fulfill({
      response,
      json: {
        ...me,
        permissions: [...new Set([...me.permissions, ...permissions])].sort(),
        flags: { ...me.flags, [AI_ASR_DRAFTING_FLAG]: true },
      },
    });
  });
}
