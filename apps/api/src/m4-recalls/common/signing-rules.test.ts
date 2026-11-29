// Montage de M4 sur la pile réelle (lot M4-25) : règles de signature et choix du port des
// soumissions à M6. Données synthétiques.
import { M4_PERMISSION_CODES } from '@biovigil/contracts/m4';
import { describe, expect, it } from 'vitest';
import { SYNTH_M4_SERVICE_ACCOUNT, m4ServiceContext, submissionPort } from '../../modules/m4.js';
import { M4_SIGNING_RULES } from './signing-rules.js';
import { HttpM6SubmissionPort } from './submissions.js';

describe('M4 — règles de signature des instantanés', () => {
  it('une règle par type et signification, permissions de M4 connues', () => {
    const keys = M4_SIGNING_RULES.map((r) => `${r.entityType}:${r.meaning}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of M4_SIGNING_RULES) expect(M4_PERMISSION_CODES).toContain(r.permission);
  });
});

describe('M4 — port des soumissions à M6', () => {
  const warn = () => undefined;

  it('API réelle si M4_M6_BASE_URL et M4_SERVICE_TOKEN', () => {
    const p = submissionPort(
      { M4_M6_BASE_URL: 'http://m6.test', M4_SERVICE_TOKEN: 'jeton' },
      {},
      warn,
    );
    expect(p).toBeInstanceOf(HttpM6SubmissionPort);
  });

  it('en processus avec le compte de service de M4 ; refus tant que M6 n’est pas résolu', async () => {
    const seen: string[] = [];
    const late: { m6?: { request: (ctx: never, b: unknown) => Promise<never> } } = {};
    const p = submissionPort({ NODE_ENV: 'test' }, late as never, warn);
    const body = {
      sourceModule: 'm4' as const,
      sourceRef: 'm4:x',
      authority: 'HC_ROEB' as const,
      documentVersionIds: [],
    };
    await expect(p.request(body)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    late.m6 = {
      request: async (ctx: never) => {
        const c = ctx as unknown as ReturnType<typeof m4ServiceContext>;
        seen.push(`${c.actor.id}:${c.actor.roles.join(',')}`);
        return {
          body: { submission: { id: 's1' }, deliveryMode: 'package', replayed: false },
        } as never;
      },
    };
    await expect(p.request(body)).resolves.toMatchObject({ submissionId: 's1' });
    expect(seen).toEqual([`${SYNTH_M4_SERVICE_ACCOUNT}:svc_m4_supply`]);
    expect(
      m4ServiceContext(SYNTH_M4_SERVICE_ACCOUNT).actor.permissions.has('core.deadline.read'),
    ).toBe(true);
  });

  it('production sans compte de service : mode dégradé manuel', async () => {
    const messages: string[] = [];
    const p = submissionPort({ NODE_ENV: 'production' }, {}, (m) => messages.push(m));
    await expect(
      p.request({
        sourceModule: 'm4',
        sourceRef: 'x',
        authority: 'HC_ROEB',
        documentVersionIds: [],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(messages).toHaveLength(1);
  });
});
