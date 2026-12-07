import { describe, expect, it } from 'vitest';
import {
  normalizeAnswerToken,
  parseAnswerKeyText,
  sumPointsScaled,
  verifyExamMetadata,
} from '../services/pdf/examMetaVerifier';
import type { ParsedExamItem } from '../types/examAudit';

function makeItem(
  itemNumber: string,
  points: number,
  itemType: ParsedExamItem['itemType'] = '객관식'
): ParsedExamItem {
  return {
    itemNumber,
    pageNumber: 1,
    itemType,
    points,
    stem: `${itemNumber}번 문항`,
    choices: [],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  };
}

describe('examMetaVerifier', () => {
  it('소수점 배점 합계를 부동소수점 오차 없이 정확히 100.0점으로 검증한다', () => {
    // 3.4 + 3.6 = 7.0 (10쌍 = 70.0) + 서술형 3문항 10.0 = 100.0
    const items: ParsedExamItem[] = [];
    const answers: Record<string, string> = {};
    for (let i = 1; i <= 20; i += 1) {
      const pts = i % 2 === 1 ? 3.4 : 3.6;
      items.push(makeItem(String(i), pts, '객관식'));
      answers[String(i)] = String(((i - 1) % 5) + 1);
    }
    items.push(makeItem('서술형 1', 9.9, '서술형'));
    items.push(makeItem('서술형 2', 10.1, '서술형'));
    items.push(makeItem('서술형 3', 10.0, '서술형'));
    answers['서술형 1'] = 'x=2';
    answers['서술형 2'] = '12';
    answers['서술형 3'] = '3/5';

    expect(sumPointsScaled(items.map((it) => it.points))).toBe(100);
    const result = verifyExamMetadata(items, answers);
    expect(result.isTotalExactly100).toBe(true);
    expect(result.scoreDeltaFrom100).toBe(0);
    expect(result.totalPoints).toBe(100);
    expect(result.issues).toHaveLength(0);
  });

  it('배점 총합이 99.8점일 때 -0.2점 부족 CRITICAL 이슈를 탐지한다', () => {
    const items = [
      makeItem('1', 33.2),
      makeItem('2', 33.3),
      makeItem('3', 33.3),
    ];
    const result = verifyExamMetadata(items, { '1': '1', '2': '2', '3': '3' });
    expect(result.isTotalExactly100).toBe(false);
    expect(result.totalPoints).toBe(99.8);
    expect(result.scoreDeltaFrom100).toBe(-0.2);
    expect(result.issues.some((i) => i.code === 'TOTAL_SCORE_MISMATCH' && i.severity === 'CRITICAL')).toBe(
      true
    );
  });

  it('문항 번호 중복 및 순번 누락을 정확히 탐지한다', () => {
    const items = [
      makeItem('1', 25),
      makeItem('2', 25),
      makeItem('2', 25), // 중복
      makeItem('4', 25), // 3번 누락
    ];
    const result = verifyExamMetadata(items, { '1': '1', '2': '2', '4': '4' });
    expect(result.duplicateItemNumbers).toEqual(['2']);
    expect(result.missingSequenceNumbers).toEqual([3]);
    expect(result.issues.some((i) => i.code === 'DUPLICATE_ITEM_NUMBER')).toBe(true);
    expect(result.issues.some((i) => i.code === 'MISSING_ITEM_NUMBER')).toBe(true);
  });

  it('객관식 정답 ①번이 35%를 초과해 편중되면 WARNING을 발생시킨다', () => {
    const items = Array.from({ length: 10 }, (_, idx) => makeItem(String(idx + 1), 10));
    // 10문항 중 6문항이 1번(60%)
    const answers: Record<string, string> = {
      '1': '①',
      '2': '①',
      '3': '①',
      '4': '①',
      '5': '①',
      '6': '①',
      '7': '2',
      '8': '3',
      '9': '4',
      '10': '5',
    };
    const result = verifyExamMetadata(items, answers);
    const choice1 = result.choiceDistribution.find((c) => c.choice === '1');
    expect(choice1?.count).toBe(6);
    expect(choice1?.percentage).toBe(60);
    expect(choice1?.isBiased).toBe(true);
    expect(result.issues.some((i) => i.code === 'ANSWER_BIAS_WARNING')).toBe(true);
  });

  it('다양한 형식의 정답표 텍스트(CSV, 콜론, 원문자, 서술형)를 파싱한다', () => {
    const parsed = parseAnswerKeyText(`문항번호,정답,배점
1, ③, 4.0
2: 5
3번 ④
서술형 1: x = 5`);
    expect(parsed['1']).toBe('3');
    expect(parsed['2']).toBe('5');
    expect(parsed['3']).toBe('4');
    expect(parsed['서술형 1']).toBe('x = 5');
    expect(normalizeAnswerToken(' ② ')).toBe('2');
  });
});
