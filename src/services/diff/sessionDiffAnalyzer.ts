import type {
  AuditSessionResult,
  AuditSeverity,
  ExamItemAudit,
  ItemDiffEntry,
  ItemDiffStatus,
  SessionDiffReport,
} from '../../types/examAudit';
import { normalizeItemNumber } from '../pdf/examMetaVerifier';

const SEVERITY_RANK: Record<AuditSeverity, number> = {
  PASS: 0,
  INFO: 1,
  WARNING: 2,
  CRITICAL: 3,
};

function summarizeIssues(audit: ExamItemAudit | undefined): string[] {
  if (!audit) return [];
  return audit.issues.map((iss) => `[${iss.category}] ${iss.description}`);
}

function classifyDiffStatus(
  before: AuditSeverity | null,
  after: AuditSeverity | null
): ItemDiffStatus {
  const bRank = before ? SEVERITY_RANK[before] : 0;
  const aRank = after ? SEVERITY_RANK[after] : 0;

  // 1차에 결함(WARNING/CRITICAL/INFO)이 있었는데 2차에 PASS(또는 삭제)로 완전히 해소됨
  if (bRank > 0 && aRank === 0) {
    return 'RESOLVED';
  }
  // 1차엔 이상 없었으나(또는 신규 문항) 2차에서 결함 발생
  if (bRank === 0 && aRank > 0) {
    return 'NEW_ISSUE';
  }
  // 양쪽 다 PASS
  if (bRank === 0 && aRank === 0) {
    return 'UNCHANGED_PASS';
  }
  // 심각도 악화 (예: INFO/WARNING -> CRITICAL)
  if (aRank > bRank) {
    return 'REGRESSED';
  }
  // 심각도 완화 (예: CRITICAL -> WARNING/INFO)
  if (aRank < bRank) {
    return 'IMPROVED';
  }
  // 동일 심각도로 미해결 잔존
  return 'PERSISTING';
}

/**
 * 1차 원안지 검토 세션(baseline)과 2차 원안지 검토 세션(current)을 문항별로 결정론적 비교합니다.
 */
export function compareAuditSessions(
  baseline: AuditSessionResult,
  current: AuditSessionResult
): SessionDiffReport {
  const beforeMap = new Map<string, ExamItemAudit>();
  for (const audit of baseline.audits) {
    beforeMap.set(normalizeItemNumber(audit.itemNumber), audit);
  }

  const afterMap = new Map<string, ExamItemAudit>();
  for (const audit of current.audits) {
    afterMap.set(normalizeItemNumber(audit.itemNumber), audit);
  }

  const allItemNumbers = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()])).sort(
    (a, b) => a.localeCompare(b, 'ko', { numeric: true })
  );

  let resolvedCount = 0;
  let persistingCount = 0;
  let newIssueCount = 0;
  let regressedCount = 0;
  let improvedCount = 0;

  const entries: ItemDiffEntry[] = allItemNumbers.map((itemNumber) => {
    const before = beforeMap.get(itemNumber);
    const after = afterMap.get(itemNumber);

    const beforeSev = before?.severity ?? null;
    const afterSev = after?.severity ?? null;
    const status = classifyDiffStatus(beforeSev, afterSev);

    if (status === 'RESOLVED') resolvedCount += 1;
    else if (status === 'PERSISTING') persistingCount += 1;
    else if (status === 'NEW_ISSUE') newIssueCount += 1;
    else if (status === 'REGRESSED') regressedCount += 1;
    else if (status === 'IMPROVED') improvedCount += 1;

    const beforeCats = new Set((before?.issues ?? []).map((i) => i.category));
    const afterCats = new Set((after?.issues ?? []).map((i) => i.category));

    const resolvedIssues = (before?.issues ?? [])
      .filter((i) => !afterCats.has(i.category))
      .map((i) => `[${i.category}] ${i.description}`);

    const persistingIssues = (after?.issues ?? [])
      .filter((i) => beforeCats.has(i.category))
      .map((i) => `[${i.category}] ${i.description}`);

    const newIssues = (after?.issues ?? [])
      .filter((i) => !beforeCats.has(i.category))
      .map((i) => `[${i.category}] ${i.description}`);

    // 같은 카테고리라도 내용이 바뀐 경우나 PASS로 간 경우 보정
    if (status === 'RESOLVED' && resolvedIssues.length === 0) {
      resolvedIssues.push(...summarizeIssues(before));
    }

    return {
      itemNumber,
      pageNumber: after?.pageNumber ?? before?.pageNumber ?? 1,
      status,
      beforeSeverity: beforeSev,
      afterSeverity: afterSev,
      beforePoints: before?.points ?? null,
      afterPoints: after?.points ?? null,
      beforeTeacherAnswer: before?.teacherAnswer ?? '',
      afterTeacherAnswer: after?.teacherAnswer ?? '',
      resolvedIssues,
      persistingIssues,
      newIssues,
    };
  });

  // 중요도 순 정렬: REGRESSED / NEW_ISSUE / PERSISTING / IMPROVED / RESOLVED / UNCHANGED_PASS
  const statusOrder: Record<ItemDiffStatus, number> = {
    REGRESSED: 0,
    NEW_ISSUE: 1,
    PERSISTING: 2,
    IMPROVED: 3,
    RESOLVED: 4,
    UNCHANGED_PASS: 5,
  };
  entries.sort((a, b) => {
    const diff = statusOrder[a.status] - statusOrder[b.status];
    if (diff !== 0) return diff;
    return a.itemNumber.localeCompare(b.itemNumber, 'ko', { numeric: true });
  });

  return {
    baselineTitle: baseline.examTitle,
    baselineAuditedAt: baseline.auditedAt,
    currentTitle: current.examTitle,
    currentAuditedAt: current.auditedAt,
    summary: {
      resolvedCount,
      persistingCount,
      newIssueCount,
      regressedCount,
      improvedCount,
      scoreBefore: baseline.metaVerification.totalPoints,
      scoreAfter: current.metaVerification.totalPoints,
      criticalBefore: baseline.audits.filter((a) => a.severity === 'CRITICAL').length,
      criticalAfter: current.audits.filter((a) => a.severity === 'CRITICAL').length,
    },
    entries,
  };
}
