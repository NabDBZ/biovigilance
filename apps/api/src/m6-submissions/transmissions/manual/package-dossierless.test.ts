// Paquet sans dossier pour les canaux qui n'en ont pas (décision 2026-11-29-m4-routes-ajoutees §5)
// et courriel en repli pour HC_SHORTAGES (QO-45). Données synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM6TestBed } from '../../test-support/setup.js';
import { dossierlessFolder } from './package.service.js';

const pdf = (t: ReturnType<typeof createM6TestBed>, name: string) =>
  t.documents.add({
    bytes: new TextEncoder().encode(`%PDF-1.7 SYNTH ${name}`),
    filename: `${name}.pdf`,
    mime: 'application/pdf',
  });

describe('M6 — paquet sans dossier (courriel, portail, courrier)', () => {
  it('assemble un avis par courriel au ROEB sans dossier', async () => {
    const t = createM6TestBed();
    await t.enrollments.seedDefaults(t.system());
    const svc = t.service('m4');
    const { body } = await t.submissions.request(svc, {
      sourceModule: 'm4',
      sourceRef: 'm4:recall:synth:initial',
      authority: 'HC_ROEB',
      channelHint: 'email',
      documentVersionIds: [await pdf(t, 'frm0356')],
    });
    const ra = t.as('regulatory_affairs');
    const pkg = await t.packages.assemble(ra, body.package.id as UUID, { format: 'non_ectd' });
    expect(pkg.topLevelFolder).toBe(dossierlessFolder(body.submission.id));
    expect(pkg.status).not.toBe('draft');
    // eCTD sans dossier : refusé.
    const { body: b2 } = await t.submissions.request(svc, {
      sourceModule: 'm4',
      sourceRef: 'm4:recall:synth:ectd',
      authority: 'HC_ROEB',
      channelHint: 'email',
      documentVersionIds: [await pdf(t, 'autre')],
    });
    const err = (await t.packages
      .assemble(ra, b2.package.id as UUID, { format: 'ectd', sequence: '0000' })
      .catch((e: unknown) => e)) as BiovigilError;
    expect(err.details?.reason ?? err.message).toMatch(/DOSSIER_NOT_FOUND/);
  });

  it('HC_SHORTAGES admet le courriel en repli (QO-45)', async () => {
    const t = createM6TestBed();
    await t.enrollments.seedDefaults(t.system());
    const { body } = await t.submissions.request(t.service('m4'), {
      sourceModule: 'm4',
      sourceRef: 'm4:discontinuation:synth:minister_notice',
      authority: 'HC_SHORTAGES',
      channelHint: 'email',
      documentVersionIds: [await pdf(t, 'avis')],
    });
    expect(body.submission).toMatchObject({ authority: 'HC_SHORTAGES', channel: 'email' });
    expect(body.deliveryMode).toBe('package');
  });
});
