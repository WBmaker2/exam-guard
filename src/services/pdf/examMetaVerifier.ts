import type {
  AnswerChoiceDistribution,
  BlueprintItemExpectation,
  BlueprintPointMismatch,
  ExamMetaVerification,
  MetaVerificationIssue,
  ParsedExamItem,
} from '../../types/examAudit';

const CIRCLED_TO_DIGIT: Record<string, string> = {
  '①': '1',
  '②': '2',
  '③': '3',
  '④': '4',
  '⑤': '5',
  '⑥': '6',
  '⑦': '7',
  '⑧': '8',
  '⑨': '9',
};

/**
 * 원문자(①~⑤) 및 불필요한 공백·문항 표기를 정규화합니다.
 */
export function normalizeAnswerToken(raw: string): string {
  let normalized = raw.trim();
  for (const [circled, digit] of Object.entries(CIRCLED_TO_DIGIT)) {
    normalized = normalized.replaceAll(circled, digit);
  }
  return normalized.replace(/\s+/g, ' ').trim();
}

/**
 * 문항 번호 정규화 (예: "1번" -> "1", "01" -> "1", "서술형1" -> "서술형 1")
 */
export function normalizeItemNumber(raw: string): string {
  const cleaned = raw.trim().replace(/^문항\s*/i, '').replace(/번$/, '').trim();
  if (/^\d+$/.test(cleaned)) {
    return String(parseInt(cleaned, 10));
  }
  return cleaned
    .replace(/^(서술형|논술형|단답형)\s*(\d+)$/, '$1 $2')
    .replace(/\s+/g, ' ');
}

/**
 * 교사가 입력한 정답표 텍스트(CSV, TSV, 콜론 구분, 번호+정답 줄바꿈)를 파싱합니다.
 * 예:
 * - "1, 3" 또는 "1: ③" 또는 "1번 3"
 * - "서술형 1: x = 2"
 * - "1,3,3.5" (CSV에 배점 컬럼이 포함되어 있어도 2번째 컬럼을 정답으로 인식)
 */
export function parseAnswerKeyText(text: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!text.trim()) return map;

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  for (const line of lines) {
    // 헤더 행 스킵 (예: "문항번호,정답" 또는 "번호,정답,배점")
    if (/^(문항\s*번호|번호|문항|no\.?|item)/i.test(line) && /(정답|답안|answer)/i.test(line)) {
      continue;
    }

    // 1) 콜론/등호/탭/쉼표 구분자 우선
    const delimiterMatch = line.match(/^([^,:=\t]+)\s*[,:=\t]\s*(.+)$/);
    if (delimiterMatch) {
      const rawKey = delimiterMatch[1].trim();
      let rawVal = delimiterMatch[2].trim();
      // CSV에 3번째 컬럼(배점 등)이 붙은 경우: 객관식 숫자 뒤 쉼표 분리
      if (line.includes(',') && !rawKey.includes('서술') && !rawKey.includes('논술')) {
        const csvCols = line.split(',').map((c) => c.trim());
        if (csvCols.length >= 2) {
          rawVal = csvCols[1];
        }
      }
      const key = normalizeItemNumber(rawKey);
      const val = normalizeAnswerToken(rawVal);
      if (key && val) {
        map[key] = val;
      }
      continue;
    }

    // 2) 공백 구분 (예: "1 ③" 또는 "12 4" 또는 "서술형 1 2x+3")
    const subjSpaceMatch = line.match(/^((?:서술형|논술형|단답형)\s*\d+)\s+(.+)$/);
    if (subjSpaceMatch) {
      const key = normalizeItemNumber(subjSpaceMatch[1]);
      const val = normalizeAnswerToken(subjSpaceMatch[2]);
      if (key && val) map[key] = val;
      continue;
    }

    const simpleSpaceMatch = line.match(/^(\d+)\s*번?\s+(.+)$/);
    if (simpleSpaceMatch) {
      const key = normalizeItemNumber(simpleSpaceMatch[1]);
      const val = normalizeAnswerToken(simpleSpaceMatch[2]);
      if (key && val) map[key] = val;
    }
  }

  return map;
}

/**
 * 부동소수점 오차 방지를 위한 정수 스케일(x100) 배점 합산 유틸
 */
export function sumPointsScaled(pointsList: number[]): number {
  const scaledTotal = pointsList.reduce((acc, p) => {
    if (!Number.isFinite(p)) return acc;
    return acc + Math.round(p * 100);
  }, 0);
  return scaledTotal / 100;
}

/**
 * 결정론적 1차 메타 검산기:
 * 1) 배점 총합 = 100.0점 일치 여부 (정수 스케일 연산으로 3.4+3.6 등 부동소수점 오차 차단)
 * 2) 문항 번호 중복 및 연속성(누락) 검사
 * 3) 정답표 누락 문항 검출
 * 4) 객관식 정답 번호(①~⑤) 편중 통계 (단일 선지 35% 초과 또는 0% 누락 시 경고)
 */
export function verifyExamMetadata(
  items: ParsedExamItem[],
  teacherAnswerMap: Record<string, string>,
  blueprintExpectations: BlueprintItemExpectation[] = []
): ExamMetaVerification {
  const issues: MetaVerificationIssue[] = [];

  let objectiveCount = 0;
  let subjectiveCount = 0;
  const objectivePointsList: number[] = [];
  const subjectivePointsList: number[] = [];
  const invalidPointItems: string[] = [];

  const seenCounts = new Map<string, number>();
  const numericSequence: number[] = [];
  const missingAnswerItems: string[] = [];

  // 객관식 정답 번호 카운트 ("1"~"5")
  const choiceCounts: Record<string, number> = {
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
    '5': 0,
  };
  let countedObjectiveAnswers = 0;

  for (const item of items) {
    const normNum = normalizeItemNumber(item.itemNumber);
    seenCounts.set(normNum, (seenCounts.get(normNum) ?? 0) + 1);

    if (/^\d+$/.test(normNum)) {
      numericSequence.push(parseInt(normNum, 10));
    }

    if (!Number.isFinite(item.points) || item.points <= 0) {
      invalidPointItems.push(normNum);
    }

    if (item.itemType === '객관식') {
      objectiveCount += 1;
      objectivePointsList.push(item.points);
    } else {
      subjectiveCount += 1;
      subjectivePointsList.push(item.points);
    }

    const ans = teacherAnswerMap[normNum] ?? teacherAnswerMap[item.itemNumber];
    if (!ans || !ans.trim()) {
      missingAnswerItems.push(normNum);
    } else if (item.itemType === '객관식') {
      const normalizedAns = normalizeAnswerToken(ans);
      if (normalizedAns in choiceCounts) {
        choiceCounts[normalizedAns] += 1;
        countedObjectiveAnswers += 1;
      }
    }
  }

  // 1) 배점 합계 검사 (정수 스케일)
  const objectivePoints = sumPointsScaled(objectivePointsList);
  const subjectivePoints = sumPointsScaled(subjectivePointsList);
  const totalPoints = sumPointsScaled([...objectivePointsList, ...subjectivePointsList]);
  const scaledDelta = Math.round(totalPoints * 100) - 10000;
  const isTotalExactly100 = items.length > 0 && scaledDelta === 0;
  const scoreDeltaFrom100 = scaledDelta / 100;

  if (items.length > 0 && !isTotalExactly100) {
    const direction = scoreDeltaFrom100 > 0 ? `+${scoreDeltaFrom100.toFixed(1)}점 초과` : `${Math.abs(scoreDeltaFrom100).toFixed(1)}점 부족`;
    issues.push({
      code: 'TOTAL_SCORE_MISMATCH',
      severity: 'CRITICAL',
      message: `배점 총합이 ${totalPoints.toFixed(1)}점으로 100.0점 기준과 일치하지 않습니다 (${direction}).`,
      relatedItems: [],
    });
  }

  if (invalidPointItems.length > 0) {
    issues.push({
      code: 'INVALID_POINTS',
      severity: 'WARNING',
      message: `배점이 누락되었거나 0점 이하로 인식된 문항이 ${invalidPointItems.length}건 있습니다.`,
      relatedItems: invalidPointItems,
    });
  }

  // 2) 문항 번호 중복 검사
  const duplicateItemNumbers = Array.from(seenCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([num]) => num);

  if (duplicateItemNumbers.length > 0) {
    issues.push({
      code: 'DUPLICATE_ITEM_NUMBER',
      severity: 'CRITICAL',
      message: `문항 번호가 중복되었습니다: ${duplicateItemNumbers.join(', ')}번`,
      relatedItems: duplicateItemNumbers,
    });
  }

  // 3) 숫자 문항 번호 연속성(누락) 검사
  const missingSequenceNumbers: number[] = [];
  if (numericSequence.length > 0) {
    const uniqueNums = Array.from(new Set(numericSequence)).sort((a, b) => a - b);
    const maxNum = uniqueNums[uniqueNums.length - 1];
    const numSet = new Set(uniqueNums);
    for (let n = 1; n <= maxNum; n += 1) {
      if (!numSet.has(n)) {
        missingSequenceNumbers.push(n);
      }
    }
    if (missingSequenceNumbers.length > 0) {
      issues.push({
        code: 'MISSING_ITEM_NUMBER',
        severity: 'CRITICAL',
        message: `문항 번호 순번 중 누락된 번호가 있습니다: ${missingSequenceNumbers.join(', ')}번`,
        relatedItems: missingSequenceNumbers.map(String),
      });
    }
  }

  // 4) 정답표 누락 검사
  if (Object.keys(teacherAnswerMap).length > 0 && missingAnswerItems.length > 0) {
    issues.push({
      code: 'MISSING_TEACHER_ANSWER',
      severity: 'WARNING',
      message: `출제자 정답표에 답안이 누락된 문항이 있습니다: ${missingAnswerItems.join(', ')}`,
      relatedItems: missingAnswerItems,
    });
  }

  // 5) 객관식 정답 번호 편중 검사
  const choiceDistribution: AnswerChoiceDistribution[] = ['1', '2', '3', '4', '5'].map((choice) => {
    const count = choiceCounts[choice];
    const percentage =
      countedObjectiveAnswers > 0 ? Math.round((count / countedObjectiveAnswers) * 1000) / 10 : 0;
    // 객관식 5문항 이상일 때 단일 보기 35% 초과 시 편중 경고
    const isBiased = countedObjectiveAnswers >= 5 && percentage > 35;
    return { choice, count, percentage, isBiased };
  });

  const biasedChoices = choiceDistribution.filter((c) => c.isBiased);
  if (biasedChoices.length > 0) {
    const summary = biasedChoices
      .map((c) => `${c.choice}번(${c.count}문항, ${c.percentage}%)`)
      .join(', ');
    issues.push({
      code: 'ANSWER_BIAS_WARNING',
      severity: 'WARNING',
      message: `객관식 정답 번호가 특정 선지에 과도하게 편중되어 있습니다: ${summary}`,
      relatedItems: [],
    });
  }

  // 6) 원안지 배점 vs 이원목적분류표 배점 결정론적 교차 검산
  const blueprintPointMismatches: BlueprintPointMismatch[] = [];
  if (blueprintExpectations.length > 0) {
    const expMap = new Map<string, BlueprintItemExpectation>();
    for (const exp of blueprintExpectations) {
      expMap.set(normalizeItemNumber(exp.itemNumber), exp);
    }

    if (items.length > 0 && blueprintExpectations.length !== items.length) {
      issues.push({
        code: 'BLUEPRINT_ITEM_COUNT_MISMATCH',
        severity: 'WARNING',
        message: `원안지 문항 수(${items.length}문항)와 이원목적분류표 문항 수(${blueprintExpectations.length}문항)가 일치하지 않습니다.`,
        relatedItems: [],
      });
    }

    for (const item of items) {
      const normNum = normalizeItemNumber(item.itemNumber);
      const exp = expMap.get(normNum);
      if (exp && typeof exp.expectedPoints === 'number' && Number.isFinite(exp.expectedPoints)) {
        const examScaled = Math.round(item.points * 100);
        const bpScaled = Math.round(exp.expectedPoints * 100);
        if (examScaled !== bpScaled) {
          blueprintPointMismatches.push({
            itemNumber: normNum,
            examPoints: item.points,
            blueprintPoints: exp.expectedPoints,
          });
        }
      }
    }

    if (blueprintPointMismatches.length > 0) {
      const detail = blueprintPointMismatches
        .map((m) => `${m.itemNumber}번(원안지 ${m.examPoints}점 ≠ 분류표 ${m.blueprintPoints}점)`)
        .join(', ');
      issues.push({
        code: 'BLUEPRINT_POINTS_MISMATCH',
        severity: 'CRITICAL',
        message: `원안지 표기 배점과 이원목적분류표 배점이 불일치합니다: ${detail}`,
        relatedItems: blueprintPointMismatches.map((m) => m.itemNumber),
      });
    }
  }

  return {
    totalItems: items.length,
    objectiveCount,
    subjectiveCount,
    totalPoints,
    objectivePoints,
    subjectivePoints,
    isTotalExactly100,
    scoreDeltaFrom100,
    duplicateItemNumbers,
    missingSequenceNumbers,
    missingAnswerItems,
    choiceDistribution,
    blueprintPointMismatches,
    issues,
  };
}
