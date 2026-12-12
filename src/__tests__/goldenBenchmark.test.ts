import { describe, expect, it } from 'vitest';
import { createGoldenBenchmarkCase } from '../data/goldenBenchmarkFixtures';
import { reconcileAuditWithTeacherAnswer } from '../services/gemini/answerMatcher';
import { verifyExamMetadata } from '../services/pdf/examMetaVerifier';

describe('골든 벤치마크 회귀 테스트셋 (Recall 100% / False Positive 0%)', () => {
  it('12문항 골든 시험지의 모든 주입 결함을 누락 없이 100% 탐지하고 정상 문항 오탐은 0건이다', () => {
    const fixture = createGoldenBenchmarkCase();

    // 1) 결정론적 배점·분류표·정답 분포 검산 회귀 검증
    const meta = verifyExamMetadata(
      fixture.items,
      fixture.teacherAnswers,
      fixture.blueprintExpectations
    );
    const detectedCodes = meta.issues.map((i) => i.code);
    for (const expectedCode of fixture.expectedMetaIssueCodes) {
      expect(detectedCodes).toContain(expectedCode);
    }
    expect(meta.totalPoints).toBe(98.5);
    expect(meta.blueprintPointMismatches).toEqual([
      { itemNumber: '3', examPoints: 7.5, blueprintPoints: 9.0 },
    ]);

    // 2) 문항별 블라인드 정답 대조 CRITICAL 승격 Recall & FPR 검증
    const reconciledAudits = fixture.items.map((item) =>
      reconcileAuditWithTeacherAnswer(
        item,
        fixture.stage2Outputs[item.itemNumber],
        fixture.teacherAnswers[item.itemNumber]
      )
    );

    const detectedCritical = reconciledAudits
      .filter((a) => a.severity === 'CRITICAL')
      .map((a) => a.itemNumber);

    const truePositives = detectedCritical.filter((n) => fixture.expectedCriticalItems.includes(n));
    const falsePositives = detectedCritical.filter((n) => fixture.expectedCleanPassItems.includes(n));

    const recall = truePositives.length / fixture.expectedCriticalItems.length;
    const falsePositiveRate = falsePositives.length / fixture.expectedCleanPassItems.length;

    expect(recall).toBe(1.0);
    expect(falsePositiveRate).toBe(0.0);
    expect(detectedCritical).toEqual(fixture.expectedCriticalItems);
  });
});
