import { describe, expect, it } from 'vitest';
import { reconcileAuditWithTeacherAnswer } from '../services/gemini/answerMatcher';
import type { ParsedExamItem } from '../types/examAudit';

const SAMPLE_ITEM: ParsedExamItem = {
  itemNumber: '4',
  pageNumber: 2,
  itemType: '객관식',
  points: 4.5,
  stem: '방정식 $\\log_2(x-1) + \\log_2(x-3) = 3$의 해는?',
  choices: [
    { label: '1', text: '4' },
    { label: '2', text: '5' },
    { label: '3', text: '6' },
    { label: '4', text: '$\\log_2 32$' },
    { label: '5', text: '7' },
  ],
  conditions: '단, $x > 3$',
  figureDescription: '',
  hasVisualElement: false,
};

describe('answerMatcher (블라인드 독립 풀이 vs 출제자 정답 대조)', () => {
  it('AI 독립 풀이가 복수정답(["2", "4"])을 도출하면 자동으로 CRITICAL 등급으로 승격한다', () => {
    const audit = reconcileAuditWithTeacherAnswer(
      SAMPLE_ITEM,
      {
        itemNumber: '4',
        aiDerivedAnswers: ['2', '4'],
        severity: 'WARNING', // 모델이 낮게 분류했더라도 CRITICAL 강제 승격
        independentSolution: 'x = 5이므로 ②와 ④가 모두 정답',
        codeVerificationSummary: 'matches = ["2", "4"]',
        issues: [],
      },
      '②'
    );

    expect(audit.answerMatchStatus).toBe('MULTIPLE_ANSWERS');
    expect(audit.severity).toBe('CRITICAL');
    expect(audit.issues.some((i) => i.category === '복수정답 의심')).toBe(true);
  });

  it('출제자 정답표("3")와 AI 독립 풀이 정답(["4"])이 불일치하면 자동 CRITICAL 승격한다', () => {
    const audit = reconcileAuditWithTeacherAnswer(
      SAMPLE_ITEM,
      {
        itemNumber: '4',
        aiDerivedAnswers: ['4'],
        severity: 'PASS',
        independentSolution: '검산 결과 48이므로 4번',
        codeVerificationSummary: 'sum = 48',
        issues: [],
      },
      '3'
    );

    expect(audit.answerMatchStatus).toBe('MISMATCH');
    expect(audit.severity).toBe('CRITICAL');
    expect(audit.issues.some((i) => i.category === '정답 없음/불일치')).toBe(true);
  });

  it('AI 독립 풀이 결과 정답이 없으면([]) 자동 CRITICAL 승격한다', () => {
    const audit = reconcileAuditWithTeacherAnswer(
      SAMPLE_ITEM,
      {
        itemNumber: '4',
        aiDerivedAnswers: [],
        severity: 'INFO',
        independentSolution: '보기 중 일치하는 값이 없음',
        codeVerificationSummary: null,
        issues: [],
      },
      '2'
    );

    expect(audit.answerMatchStatus).toBe('NO_ANSWER');
    expect(audit.severity).toBe('CRITICAL');
  });

  it('원문자("②")와 숫자("2")가 일치하고 이슈가 없으면 MATCH · PASS를 반환한다', () => {
    const audit = reconcileAuditWithTeacherAnswer(
      SAMPLE_ITEM,
      {
        itemNumber: '4',
        aiDerivedAnswers: ['2'],
        severity: 'PASS',
        independentSolution: 'x = 5',
        codeVerificationSummary: null,
        issues: [],
      },
      '②'
    );

    expect(audit.answerMatchStatus).toBe('MATCH');
    expect(audit.severity).toBe('PASS');
    expect(audit.issues).toHaveLength(0);
  });
});
