// Règles d'affichage de M5 (prochaine action, responsable, échéance, échelle du Gantt).
import { describe, expect, it } from 'vitest';
import {
  displayedDue,
  ganttScale,
  nextAction,
  ownerRole,
  signedDays,
} from '../../app/[locale]/(m5)/_lib/model';

describe('M5 — règles d’affichage', () => {
  it('prochaine action selon l’état (§3.2)', () => {
    expect(nextAction('planned')).toBe('start');
    expect(nextAction('in_preparation')).toBe('submit');
    expect(nextAction('clock_stopped')).toBe('respond');
    expect(nextAction('active')).toBeNull();
  });

  it('responsable : qp_rsd pour un permis, sinon regulatory_affairs', () => {
    expect(ownerRole('import_permit')).toBe('qp_rsd');
    expect(ownerRole('admin_submission_loa')).toBe('regulatory_affairs');
  });

  it('échéance affichée : norme, dépôt prévu, expiration', () => {
    const base = {
      standardDueAt: null,
      plannedSubmissionAt: null,
      expiresAt: null,
      submittedAt: null,
      decisionAt: null,
    };
    expect(displayedDue(base)).toBeNull();
    expect(displayedDue({ ...base, plannedSubmissionAt: '2027-05-03T14:00:00Z' })?.kind).toBe(
      'planned',
    );
    expect(
      displayedDue({
        ...base,
        standardDueAt: '2027-06-20T03:59:59Z',
        submittedAt: '2027-05-03T14:00:00Z',
      })?.kind,
    ).toBe('standard');
    expect(displayedDue({ ...base, expiresAt: '2031-03-31T04:00:00Z' })?.kind).toBe('expiry');
  });

  it('échelle du Gantt et écart signé', () => {
    const s = ganttScale(['2026-12-01', '2027-12-01', '2027-06-01']);
    expect(s.pct('2026-12-01')).toBe(0);
    expect(s.pct('2027-12-01')).toBe(100);
    expect(Math.round(s.pct('2027-06-01'))).toBe(50);
    expect(signedDays(61)).toBe('+61');
    expect(signedDays(-11)).toBe('−11');
    expect(signedDays(0)).toBe('0');
  });
});
