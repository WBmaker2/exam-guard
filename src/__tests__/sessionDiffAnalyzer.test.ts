import { describe, expect, it } from 'vitest';
import { createDemoAuditResult, createDemoBaselineAuditResult } from '../data/sampleAuditDemo';
import { compareAuditSessions } from '../services/diff/sessionDiffAnalyzer';

describe('sessionDiffAnalyzer (1차 ↔ 2차 원안지 수정 비교)', () => {
  it('1차 기준선 대비 해결됨(RESOLVED), 미해결 잔존(PERSISTING), 신규 결함(NEW_ISSUE)을 정확히 분류한다', () => {
    const baseline = createDemoBaselineAuditResult();
    const current = createDemoAuditResult();

    const diff = compareAuditSessions(baseline, current);

    expect(diff.summary.resolvedCount).toBe(2); // 3번, 5번 해결됨
    expect(diff.summary.persistingCount).toBe(4); // 2번(INFO), 4번(CRITICAL), 6번(CRITICAL), 서술형 1(WARNING)
    expect(diff.summary.newIssueCount).toBe(1); // 8번(WARNING) 신규 발생
    expect(diff.summary.scoreBefore).toBe(96.0);
    expect(diff.summary.scoreAfter).toBe(98.0);
    expect(diff.summary.criticalBefore).toBe(3); // 3번, 4번, 6번
    expect(diff.summary.criticalAfter).toBe(2); // 4번, 6번

    const item3 = diff.entries.find((e) => e.itemNumber === '3');
    const item4 = diff.entries.find((e) => e.itemNumber === '4');
    const item8 = diff.entries.find((e) => e.itemNumber === '8');

    expect(item3?.status).toBe('RESOLVED');
    expect(item3?.beforePoints).toBe(7.0);
    expect(item3?.afterPoints).toBe(9.0);
    expect(item4?.status).toBe('PERSISTING');
    expect(item8?.status).toBe('NEW_ISSUE');
  });

  it('심각도가 WARNING에서 CRITICAL로 악화된 문항을 REGRESSED로 판정한다', () => {
    const baseline = createDemoAuditResult();
    const current = createDemoAuditResult();

    // 8번을 1차 WARNING -> 2차 CRITICAL로 악화 시뮬레이션
    current.audits = current.audits.map((a) =>
      a.itemNumber === '8'
        ? {
            ...a,
            severity: 'CRITICAL',
            issues: [
              ...a.issues,
              {
                category: '복수정답 의심',
                severity: 'CRITICAL',
                description: '보기 2와 4가 동일',
                problematicSpan: '2, 4',
                suggestedFix: '수정 필요',
              },
            ],
          }
        : a
    );

    const diff = compareAuditSessions(baseline, current);
    const item8 = diff.entries.find((e) => e.itemNumber === '8');
    expect(item8?.status).toBe('REGRESSED');
    expect(diff.summary.regressedCount).toBe(1);
  });
});
