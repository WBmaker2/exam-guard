import type { AuditIssueDetail, AuditSeverity, ExamItemAudit, ParsedExamItem } from '../../types/examAudit';
import { normalizeAnswerToken, normalizeItemNumber } from '../pdf/examMetaVerifier';

export interface Stage2RawAudit {
  itemNumber: string;
  aiDerivedAnswers: string[];
  severity: AuditSeverity;
  independentSolution: string;
  codeVerificationSummary: string | null;
  issues: AuditIssueDetail[];
}

const SEVERITY_RANK: Record<AuditSeverity, number> = {
  PASS: 0,
  INFO: 1,
  WARNING: 2,
  CRITICAL: 3,
};

function maxSeverity(a: AuditSeverity, b: AuditSeverity): AuditSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

/**
 * 답안 비교를 위해 객관식 숫자/원문자/수식 공백 등을 느슨하게 정규화합니다.
 */
export function canonicalizeComparableAnswer(raw: string): string {
  const token = normalizeAnswerToken(raw);
  // 괄호나 '번' 접미어 제거 (예: "(3)" -> "3", "3번" -> "3")
  const strippedChoice = token.replace(/^\((\d)\)$/, '$1').replace(/^(\d)\s*번$/, '$1');
  if (/^\d+$/.test(strippedChoice)) {
    return strippedChoice;
  }
  return strippedChoice.replace(/\s+/g, '').toLowerCase();
}

/**
 * 블라인드 Stage 2 독립 풀이 결과와 출제자 정답표를 교차 대조합니다.
 * - 복수정답(aiDerivedAnswers.length >= 2) → 자동 CRITICAL 승격
 * - 정답 없음(aiDerivedAnswers.length === 0) → 자동 CRITICAL 승격
 * - 출제자 정답과 AI 독립 도출 정답 불일치 → 자동 CRITICAL 승격
 */
export function reconcileAuditWithTeacherAnswer(
  parsedItem: ParsedExamItem,
  stage2Audit: Stage2RawAudit,
  teacherAnswerRaw: string | undefined,
  codeExecutionRawLog: string | null = null
): ExamItemAudit {
  const teacherAnswer = teacherAnswerRaw ? normalizeAnswerToken(teacherAnswerRaw) : '';
  const aiAnswers = stage2Audit.aiDerivedAnswers
    .map((a) => normalizeAnswerToken(a))
    .filter((a) => a.length > 0);

  let severity: AuditSeverity = stage2Audit.severity;
  const issues: AuditIssueDetail[] = [...stage2Audit.issues];
  let answerMatchStatus: ExamItemAudit['answerMatchStatus'] = 'UNVERIFIED';

  // 1) 복수정답 여부 최우선 판별
  if (aiAnswers.length >= 2) {
    answerMatchStatus = 'MULTIPLE_ANSWERS';
    severity = 'CRITICAL';
    const hasAlready = issues.some((i) => i.category === '복수정답 의심');
    if (!hasAlready) {
      issues.unshift({
        category: '복수정답 의심',
        severity: 'CRITICAL',
        description: `AI 독립 풀이 결과 ${aiAnswers.length}개의 선지(${aiAnswers.join(', ')})가 모두 정답 조건을 충족할 가능성이 높습니다.`,
        problematicSpan: `도출 후보 정답: ${aiAnswers.join(', ')}`,
        suggestedFix: '정답 외 후보 선지의 조건 또는 수치를 수정하여 유일한 정답만 성립하도록 발문·선지를 재검토하십시오.',
      });
    }
  } else if (aiAnswers.length === 0) {
    // 2) 정답 없음 판별
    answerMatchStatus = 'NO_ANSWER';
    severity = 'CRITICAL';
    const hasAlready = issues.some((i) => i.category === '정답 없음/불일치');
    if (!hasAlready) {
      issues.unshift({
        category: '정답 없음/불일치',
        severity: 'CRITICAL',
        description: 'AI 독립 풀이 및 검산 결과, 주어진 보기(선지) 중 조건을 만족하는 정답을 찾을 수 없습니다.',
        problematicSpan: '선지 전체',
        suggestedFix: '발문의 수치·단서 조건 또는 보기 계산 결과를 다시 검산하십시오.',
      });
    }
  } else if (teacherAnswer) {
    // 3) 단일 도출 정답 vs 출제자 정답 대조
    const canonTeacher = canonicalizeComparableAnswer(teacherAnswer);
    const canonAi = canonicalizeComparableAnswer(aiAnswers[0]);

    if (canonTeacher === canonAi) {
      answerMatchStatus = 'MATCH';
    } else {
      answerMatchStatus = 'MISMATCH';
      severity = 'CRITICAL';
      const hasAlready = issues.some((i) => i.category === '정답 없음/불일치');
      if (!hasAlready) {
        issues.unshift({
          category: '정답 없음/불일치',
          severity: 'CRITICAL',
          description: `출제자 정답표(${teacherAnswer})와 AI 독립 풀이 검산 결과(${aiAnswers[0]})가 일치하지 않습니다.`,
          problematicSpan: `출제자 정답: ${teacherAnswer} ≠ AI 검산: ${aiAnswers[0]}`,
          suggestedFix: '독립 풀이 과정과 Python 검산 로그를 확인하고 정답표 오기입 또는 문항 계산 오류 여부를 점검하십시오.',
        });
      }
    }
  } else {
    answerMatchStatus = 'UNVERIFIED';
  }

  // 이슈 리스트 중 가장 높은 심각도를 최종 severity에 반영
  for (const issue of issues) {
    severity = maxSeverity(severity, issue.severity);
  }

  // Python code_execution 로그 결합
  const combinedCodeLog = [stage2Audit.codeVerificationSummary, codeExecutionRawLog]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n\n---\n\n');

  return {
    itemNumber: normalizeItemNumber(parsedItem.itemNumber),
    pageNumber: parsedItem.pageNumber,
    itemType: parsedItem.itemType,
    points: parsedItem.points,
    stem: parsedItem.stem,
    teacherAnswer,
    aiDerivedAnswers: aiAnswers,
    answerMatchStatus,
    severity,
    independentSolution: stage2Audit.independentSolution,
    codeVerificationLog: combinedCodeLog || null,
    issues,
    resolved: false,
  };
}
