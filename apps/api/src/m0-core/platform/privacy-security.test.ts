import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '@biovigil/contracts';
import { observeAudit, type PlatformServices } from './index.js';
import { PrivacyMonitor, reportingRenderer } from './privacy-security.js';

const user = (id: string) =>
  ({ actor: { kind: 'user', id }, locale: 'fr', correlationId: 'c' }) as never;

describe('montage confidentialité (REQ-M0-053, REQ-M0-051)', () => {
  it('observeAudit signale chaque écriture réussie sans changer le résultat', async () => {
    const record = vi.fn().mockResolvedValue({ seq: 1n });
    const seen = vi.fn();
    const audit = observeAudit({ record } as unknown as AuditService, seen);
    await expect(audit.record(user('u'), { action: 'export' } as never)).resolves.toEqual({
      seq: 1n,
    });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('publie un signal et notifie le rôle privacy_officer après trop de démasquages', async () => {
    const publish = vi.fn().mockResolvedValue({ eventId: 'e' });
    const notify = vi.fn().mockResolvedValue({ notificationIds: [] });
    const monitor = new PrivacyMonitor(() => new Date('2026-12-01T15:00:00Z'));
    monitor.bind({
      platform: {
        transactions: { run: (_c: unknown, fn: (c: unknown) => unknown) => fn({ tx: {} }) },
        events: { publish },
      } as unknown as PlatformServices,
      notifications: { notify } as never,
    });
    for (let i = 0; i < 60; i++) {
      monitor.onAudit(user('00000000-0000-7000-8000-0000000000aa'), {
        action: 'view_pii',
        entity: { type: 'x', id: `00000000-0000-7000-8000-${String(i).padStart(12, '0')}` },
      } as never);
    }
    await monitor.settled();
    expect(publish).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]?.[1].to).toEqual([{ role: 'privacy_officer' }]);
  });

  it("publie un incident après trois échecs de rendu d'un même fichier", async () => {
    const publish = vi.fn().mockResolvedValue({ eventId: 'e' });
    const platform = {
      transactions: { run: (_c: unknown, fn: (c: unknown) => unknown) => fn({ tx: {} }) },
      events: { publish },
    } as unknown as PlatformServices;
    const renderer = reportingRenderer(
      {
        name: 'x',
        version: async () => '1',
        convertDocxToPdfA: async () => {
          throw new Error('boom');
        },
      },
      () => platform,
    );
    for (let i = 0; i < 3; i++) {
      await expect(
        renderer.convertDocxToPdfA({ docx: new Uint8Array(), fileName: 'a.docx' }),
      ).rejects.toThrow('boom');
    }
    expect(publish).toHaveBeenCalledTimes(1);
  });
});
