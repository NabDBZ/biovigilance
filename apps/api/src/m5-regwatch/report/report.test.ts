// M5-32 : rapport mensuel au PDG — génération, signatures authored/reviewed/approved, mention
// LGO, immuabilité, échéance M5_MONTHLY_REPORT (REQ-M5-024). Données synthétiques.
import type { RequestContext } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM5TestBed, type M5TestBed } from '../test-support/setup.js';
import { torontoDay } from '../common/dates.js';
import { OGL_ATTRIBUTION_FR } from './report.service.js';

async function signNext(t: M5TestBed, ctx: RequestContext, id: string) {
  const ch = await t.reports.signChallenge(ctx, id);
  const idToken = t.biz.oidc.issueIdToken({
    sub: ctx.actor.id,
    nonce: t.biz.esign.nonceOf(ch.challengeId) ?? '',
  });
  return t.reports.sign(ctx, id, { esign: { challengeId: ch.challengeId, idToken } });
}

describe('M5-32 Rapport mensuel au PDG', () => {
  it('génération, signatures, PDF avec la mention LGO, version signée immuable', async () => {
    const t = createM5TestBed('2027-04-01T14:00:00Z');
    const ra = t.as('regulatory_affairs');
    await t.seedReference();
    await t.baselineImport.importScenarioD(ra);
    const r = await t.reports.generate(ra, { period: '2027-03' });
    expect(r.status).toBe('draft');
    const content = await t.reports.content(ra, r.id);
    expect(content.lines.join('\n')).toContain(OGL_ATTRIBUTION_FR);
    expect(content.lines.join('\n')).toContain('Estimation ; VAN avant impôts');
    expect(content.lines.join('\n')).toContain('Données de démonstration synthétiques');
    // Échéance du rapport : 1er avril + 7 j.
    const dl = (
      await t.platform.deadlines.listForEntity({
        module: 'm5',
        type: 'monthly_report',
        id: r.id as never,
      })
    )[0];
    expect(dl?.rule).toBe('M5_MONTHLY_REPORT');
    expect(torontoDay(dl!.dueAt)).toBe('2027-04-08');
    // executive_reader ne voit pas le brouillon.
    const exec = t.as('executive_reader');
    expect(await t.reports.list(exec)).toHaveLength(0);
    await expect(t.reports.exportPdf(exec, r.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect((await signNext(t, ra, r.id)).status).toBe('in_review');
    expect((await signNext(t, t.as('qa'), r.id)).status).toBe('in_review');
    // L'approbateur n'est pas un RA.
    await expect(t.reports.signChallenge(ra, r.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const approved = await signNext(t, t.as('qp_rsd'), r.id);
    expect(approved.status).toBe('approved');
    const doc = await t.biz.documents.get(ra, approved.documentId as never);
    expect(doc.currentVersion.status).toBe('signed');
    expect(doc.currentVersion.lockedAt).toBeDefined();
    const dl2 = (
      await t.platform.deadlines.listForEntity({
        module: 'm5',
        type: 'monthly_report',
        id: r.id as never,
      })
    )[0];
    expect(dl2?.status).toBe('met');

    const pdf = await t.reports.exportPdf(exec, r.id);
    const text = Buffer.from(pdf.bytes).toString('latin1');
    expect(text.startsWith('%PDF-1.7')).toBe(true);
    expect(text).toContain('Licence du gouvernement ouvert');
    expect(await t.reports.list(exec)).toHaveLength(1);
    const d = await t.reports.distribute(ra, r.id, {});
    expect(d.status).toBe('distributed');
    // Une 2e génération de la même période est refusée.
    await expect(t.reports.generate(ra, { period: '2027-03' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });
});
