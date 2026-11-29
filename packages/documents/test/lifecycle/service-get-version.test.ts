import type { RequestContext, UUID, VersionView } from '@biovigil/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { DocumentLifecycle } from '../../src/lifecycle/lifecycle.js';
import { PrismaDocumentService } from '../../src/lifecycle/service.js';
import type { DocumentRepository } from '../../src/repository/repository.js';

describe('REQ-M0-030 : DocumentService.getVersion (DECISIONS_2026-11-29b)', () => {
  it('délègue la lecture contrôlée au dépôt', async () => {
    const view = { id: '01900000-0000-7000-8000-000000000001', status: 'approved' } as VersionView;
    const getVersion = vi.fn().mockResolvedValue(view);
    const svc = new PrismaDocumentService(
      { getVersion } as unknown as DocumentRepository,
      {} as DocumentLifecycle,
    );
    const ctx = {} as RequestContext;
    await expect(svc.getVersion(ctx, view.id as UUID)).resolves.toBe(view);
    expect(getVersion).toHaveBeenCalledWith(ctx, view.id);
  });
});
