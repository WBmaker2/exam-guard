import type { BlueprintItemExpectation, ParsedExamItem } from '../types/examAudit';
import type { Stage2RawAudit } from '../services/gemini/answerMatcher';

export interface GoldenBenchmarkCase {
  items: ParsedExamItem[];
  teacherAnswers: Record<string, string>;
  blueprintExpectations: BlueprintItemExpectation[];
  stage2Outputs: Record<string, Stage2RawAudit>;
  expectedCriticalItems: string[];
  expectedCleanPassItems: string[];
  expectedMetaIssueCodes: string[];
}

/**
 * 12문항 골든 회귀 벤치마크 픽스처:
 * - 의도적 결함:
 *   1) 총점 98.5점 (-1.5점 부족) -> TOTAL_SCORE_MISMATCH
 *   2) 3번 문항 원안지 배점(7.5) ≠ 분류표 배점(9.0) -> BLUEPRINT_POINTS_MISMATCH
 *   3) 객관식 정답 ②번 5/10 (50% 편중) -> ANSWER_BIAS_WARNING
 *   4) 4번 복수정답(["2", "4"]) -> CRITICAL
 *   5) 6번 정답 불일치(출제자 "2" ≠ 검산 ["5"]) -> CRITICAL
 *   6) 9번 정답 없음([]) -> CRITICAL
 * - 정상 통과 문항: 1, 2, 3, 5, 7, 8, 10, 서술형 1, 서술형 2 (총 9문항 PASS)
 */
export function createGoldenBenchmarkCase(): GoldenBenchmarkCase {
  const items: ParsedExamItem[] = [
    { itemNumber: '1', pageNumber: 1, itemType: '객관식', points: 8.0, stem: '1번', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '2', pageNumber: 1, itemType: '객관식', points: 8.0, stem: '2번', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '3', pageNumber: 1, itemType: '객관식', points: 7.5, stem: '3번', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '4', pageNumber: 1, itemType: '객관식', points: 8.0, stem: '4번(복수정답)', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '5', pageNumber: 2, itemType: '객관식', points: 8.0, stem: '5번', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '6', pageNumber: 2, itemType: '객관식', points: 8.0, stem: '6번(정답불일치)', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '7', pageNumber: 2, itemType: '객관식', points: 8.0, stem: '7번', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '8', pageNumber: 2, itemType: '객관식', points: 8.0, stem: '8번', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '9', pageNumber: 3, itemType: '객관식', points: 8.0, stem: '9번(정답없음)', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '10', pageNumber: 3, itemType: '객관식', points: 7.0, stem: '10번', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '서술형 1', pageNumber: 3, itemType: '서술형', points: 10.0, stem: '서술형 1', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
    { itemNumber: '서술형 2', pageNumber: 3, itemType: '서술형', points: 10.0, stem: '서술형 2', choices: [], conditions: '', figureDescription: '', hasVisualElement: false },
  ];

  // 객관식 10문항 중 5문항이 '2'(50% 편중)
  const teacherAnswers: Record<string, string> = {
    '1': '2',
    '2': '2',
    '3': '1',
    '4': '2',
    '5': '3',
    '6': '2',
    '7': '2',
    '8': '4',
    '9': '5',
    '10': '1',
    '서술형 1': '12',
    '서술형 2': 'x=3',
  };

  const blueprintExpectations: BlueprintItemExpectation[] = items.map((it) => ({
    itemNumber: it.itemNumber,
    expectedPoints: it.itemNumber === '3' ? 9.0 : it.points, // 3번 배점 불일치 주입
    expectedAnswer: teacherAnswers[it.itemNumber],
  }));

  const stage2Outputs: Record<string, Stage2RawAudit> = {};
  for (const it of items) {
    if (it.itemNumber === '4') {
      stage2Outputs['4'] = {
        itemNumber: '4',
        aiDerivedAnswers: ['2', '4'],
        severity: 'WARNING',
        independentSolution: '②와 ④ 동치',
        codeVerificationSummary: 'matches=[2,4]',
        issues: [],
      };
    } else if (it.itemNumber === '6') {
      stage2Outputs['6'] = {
        itemNumber: '6',
        aiDerivedAnswers: ['5'],
        severity: 'PASS',
        independentSolution: '계산 결과 5번',
        codeVerificationSummary: 'ans=5',
        issues: [],
      };
    } else if (it.itemNumber === '9') {
      stage2Outputs['9'] = {
        itemNumber: '9',
        aiDerivedAnswers: [],
        severity: 'INFO',
        independentSolution: '해당하는 선지 없음',
        codeVerificationSummary: 'ans=None',
        issues: [],
      };
    } else {
      stage2Outputs[it.itemNumber] = {
        itemNumber: it.itemNumber,
        aiDerivedAnswers: [teacherAnswers[it.itemNumber]],
        severity: 'PASS',
        independentSolution: '정상 풀이 완료',
        codeVerificationSummary: null,
        issues: [],
      };
    }
  }

  return {
    items,
    teacherAnswers,
    blueprintExpectations,
    stage2Outputs,
    expectedCriticalItems: ['4', '6', '9'],
    expectedCleanPassItems: ['1', '2', '3', '5', '7', '8', '10', '서술형 1', '서술형 2'],
    expectedMetaIssueCodes: [
      'TOTAL_SCORE_MISMATCH',
      'ANSWER_BIAS_WARNING',
      'BLUEPRINT_POINTS_MISMATCH',
    ],
  };
}
