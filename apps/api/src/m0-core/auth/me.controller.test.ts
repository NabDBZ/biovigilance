/**
 * `GET /api/v1/m0/me` : flags publiés au navigateur (demande IA L7, registre des flags M0-50).
 * Seuls les flags déclarés `clientVisible` sont exposés (liste blanche), avec leur valeur
 * effective ; un flag illisible vaut `false` (valeur prudente).
 */
import { describe, expect, it } from 'vitest';
import {
  clientVisibleFlagKeys,
  defineManifest,
  featureFlagIssues,
  type SettingsService,
} from '@biovigil/contracts';
import { AI_ASR_DRAFTING_FLAG } from '@biovigil/contracts/ai';
import { M2_MANIFEST } from '@biovigil/contracts/m2';
import type { PrismaClient } from '@prisma/client';
import { ManifestRegistry } from '../manifest-loader/manifest-registry.js';
import { MeController } from './me.controller.js';

function settings(values: Record<string, unknown>): SettingsService {
  return {
    flag: async (key: string) => {
      const v = values[key];
      if (v instanceof Error) throw v;
      return (v ?? false) as boolean;
    },
  } as unknown as SettingsService;
}

const controller = (s?: SettingsService) =>
  new MeController({} as PrismaClient, undefined, new ManifestRegistry([M2_MANIFEST]), s);

describe('GET /me : flags côté client (liste blanche)', () => {
  it('seul m2.ai.asr_drafting.enabled est publié parmi les flags et paramètres de M2', () => {
    expect((M2_MANIFEST.featureFlags ?? []).length).toBeGreaterThan(1);
    expect(clientVisibleFlagKeys([M2_MANIFEST])).toEqual([AI_ASR_DRAFTING_FLAG]);
  });

  it('valeur prudente false, puis valeur approuvée', async () => {
    expect(await controller(settings({})).clientFlags()).toEqual({ [AI_ASR_DRAFTING_FLAG]: false });
    expect(
      await controller(
        settings({ [AI_ASR_DRAFTING_FLAG]: true, 'm2.ai.provider': 'bedrock' }),
      ).clientFlags(),
    ).toEqual({ [AI_ASR_DRAFTING_FLAG]: true });
  });

  it('sans service de paramètres ou flag illisible : false', async () => {
    expect(await controller().clientFlags()).toEqual({ [AI_ASR_DRAFTING_FLAG]: false });
    expect(
      await controller(settings({ [AI_ASR_DRAFTING_FLAG]: new Error('illisible') })).clientFlags(),
    ).toEqual({ [AI_ASR_DRAFTING_FLAG]: false });
  });

  it('un paramètre non booléen ne peut pas être déclaré visible du client', () => {
    expect(
      featureFlagIssues('m2', [
        {
          key: 'm2.ai.provider',
          prudentDefault: 'disabled',
          descriptionKey: 'm2.flags.x',
          approverRole: 'qa',
          clientVisible: true,
        },
      ]),
    ).toEqual(['m2.ai.provider : seul un flag booléen peut être exposé au client']);
    expect(() =>
      defineManifest({
        module: 'm2',
        contractsVersion: '^0.3.0',
        permissions: [],
        entityTypes: [],
        deadlineRules: [],
        events: [],
        featureFlags: [
          {
            key: 'm2.x',
            prudentDefault: 0,
            descriptionKey: 'm2.flags.x',
            approverRole: 'qa',
            clientVisible: true,
          },
        ],
      }),
    ).toThrow(/flag booléen/);
  });
});
