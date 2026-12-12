import { z } from 'zod';
import { ParsedExamItemZod, Stage2IssueZod } from '../../schemas/examSchemas';
import type {
  AuditSessionResult,
  ExamGuardSessionFile,
  SavedLocalSessionMeta,
} from '../../types/examAudit';

const LOCAL_STORAGE_KEY = 'exam_guard_saved_sessions_v1';
const MAX_LOCAL_SESSIONS = 8;

const ExamItemAuditZod = z.object({
  itemNumber: z.string(),
  pageNumber: z.number().int().min(1),
  itemType: z.enum(['객관식', '단답형', '서술형']),
  points: z.number().nonnegative(),
  stem: z.string(),
  teacherAnswer: z.string(),
  aiDerivedAnswers: z.array(z.string()),
  answerMatchStatus: z.enum(['MATCH', 'MISMATCH', 'MULTIPLE_ANSWERS', 'NO_ANSWER', 'UNVERIFIED']),
  severity: z.enum(['CRITICAL', 'WARNING', 'INFO', 'PASS']),
  independentSolution: z.string(),
  codeVerificationLog: z.string().nullable(),
  issues: z.array(Stage2IssueZod),
  curriculumAlignment: z
    .object({
      matchedStandard: z.string(),
      outOfScopeRisk: z.boolean(),
      outOfScopeReason: z.string().optional(),
      estimatedDifficulty: z.enum(['상', '중', '하']),
    })
    .optional(),
  resolved: z.boolean().optional(),
  teacherNote: z.string().optional(),
  visualImageAttached: z.boolean().optional(),
  reAuditedAt: z.string().optional(),
  doubleCheck: z
    .object({
      modelUsed: z.string(),
      verdict: z.enum(['CONFIRMED', 'POSSIBLE_FALSE_POSITIVE', 'NEEDS_TEACHER_REVIEW']),
      aiDerivedAnswers: z.array(z.string()),
      summary: z.string(),
      checkedAt: z.string(),
    })
    .optional(),
});

const MetaVerificationZod = z.object({
  totalItems: z.number().int().nonnegative(),
  objectiveCount: z.number().int().nonnegative(),
  subjectiveCount: z.number().int().nonnegative(),
  totalPoints: z.number(),
  objectivePoints: z.number(),
  subjectivePoints: z.number(),
  isTotalExactly100: z.boolean(),
  scoreDeltaFrom100: z.number(),
  duplicateItemNumbers: z.array(z.string()),
  missingSequenceNumbers: z.array(z.number()),
  missingAnswerItems: z.array(z.string()),
  choiceDistribution: z.array(
    z.object({
      choice: z.string(),
      count: z.number(),
      percentage: z.number(),
      isBiased: z.boolean(),
    })
  ),
  blueprintPointMismatches: z
    .array(
      z.object({
        itemNumber: z.string(),
        examPoints: z.number(),
        blueprintPoints: z.number(),
      })
    )
    .optional(),
  issues: z.array(
    z.object({
      code: z.enum([
        'TOTAL_SCORE_MISMATCH',
        'DUPLICATE_ITEM_NUMBER',
        'MISSING_ITEM_NUMBER',
        'MISSING_TEACHER_ANSWER',
        'ANSWER_BIAS_WARNING',
        'INVALID_POINTS',
        'BLUEPRINT_POINTS_MISMATCH',
        'BLUEPRINT_ITEM_COUNT_MISMATCH',
      ]),
      severity: z.enum(['CRITICAL', 'WARNING', 'INFO']),
      message: z.string(),
      relatedItems: z.array(z.string()),
    })
  ),
});

const BlueprintReportZod = z.object({
  overallComment: z.string(),
  curriculumComplianceScore: z.number(),
  difficultyBalanceComment: z.string(),
  difficultyDistribution: z.object({
    highCount: z.number(),
    mediumCount: z.number(),
    lowCount: z.number(),
    highPoints: z.number(),
    mediumPoints: z.number(),
    lowPoints: z.number(),
  }),
  unitSummaries: z.array(
    z.object({
      unitName: z.string(),
      standardCode: z.string(),
      itemNumbers: z.array(z.string()),
      totalPoints: z.number(),
      pointSharePercent: z.number(),
      difficultyBreakdown: z.object({
        high: z.number(),
        medium: z.number(),
        low: z.number(),
      }),
    })
  ),
  outOfScopeAlerts: z.array(
    z.object({
      itemNumber: z.string(),
      reason: z.string(),
      suggestion: z.string(),
    })
  ),
  missingStandards: z.array(z.string()),
  clueingAlerts: z
    .array(
      z.object({
        sourceItemNumber: z.string(),
        targetItemNumber: z.string(),
        severity: z.enum(['CRITICAL', 'WARNING']),
        leakedConcept: z.string(),
        suggestion: z.string(),
      })
    )
    .optional(),
});

const RubricAuditReportZod = z.object({
  overallSummary: z.string(),
  interRaterReliabilityScore: z.number(),
  itemAudits: z.array(
    z.object({
      itemNumber: z.string(),
      maxPoints: z.number(),
      ambiguityRisk: z.enum(['HIGH', 'MEDIUM', 'LOW']),
      pointsBreakdownValid: z.boolean(),
      findings: z.array(z.string()),
      suggestedRubricFix: z.string(),
      simulatedResponses: z.array(
        z.object({
          persona: z.enum(['모범 답안', '부분점수 경계 답안', '예상 오답/표기 실수']),
          sampleAnswer: z.string(),
          awardedPointsRange: z.string(),
          ambiguityNote: z.string(),
        })
      ),
    })
  ),
});

const AuditSessionResultZod = z.object({
  examTitle: z.string(),
  subject: z.string(),
  subjectProfile: z.enum(['stem', 'korean', 'english', 'social', 'general']).optional(),
  grade: z.string(),
  reviewerName: z.string().default(''),
  authorName: z.string().default(''),
  auditedAt: z.string(),
  modelUsed: z.string(),
  parsedItems: z.array(ParsedExamItemZod),
  audits: z.array(ExamItemAuditZod),
  metaVerification: MetaVerificationZod,
  blueprintReport: BlueprintReportZod.nullable(),
  rubricAuditReport: RubricAuditReportZod.nullable().optional(),
  visualVerifiedPages: z.array(z.number().int().min(1)).optional(),
  sourceFormat: z.enum(['pdf', 'image', 'hwpx']).optional(),
  isPartial: z.boolean().optional(),
  isDemoData: z.boolean().optional(),
});

export const ExamGuardSessionFileZod = z.object({
  app: z.literal('exam-guard'),
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  session: AuditSessionResultZod,
});

interface StoredLocalRecord {
  id: string;
  savedAt: string;
  session: AuditSessionResult;
}

/**
 * 보안 원칙: API 키는 직렬화 대상에서 원천적으로 제외됩니다.
 */
export function serializeSessionToJson(result: AuditSessionResult): string {
  const payload: ExamGuardSessionFile = {
    app: 'exam-guard',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    session: result,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * `.examguard.json` 파일을 런타임 Zod 스키마로 엄격 검증하여 복원합니다.
 */
export function parseSessionFromJson(jsonText: string): AuditSessionResult {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('올바른 JSON 형식이 아닙니다. ExamGuard 세션 파일(.examguard.json)인지 확인해 주세요.');
  }

  const parsed = ExamGuardSessionFileZod.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      'ExamGuard 검토 세션 형식이 올바르지 않거나 손상된 파일입니다. (필수 검토 항목 누락)'
    );
  }

  return parsed.data.session;
}

export function downloadSessionJson(result: AuditSessionResult): void {
  const json = serializeSessionToJson(result);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const safeTitle = (result.examTitle || '지필평가')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeTitle}_검토세션.examguard.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readLocalRecords(): StoredLocalRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (rec): rec is StoredLocalRecord =>
        rec && typeof rec.id === 'string' && typeof rec.savedAt === 'string' && rec.session
    );
  } catch {
    return [];
  }
}

function writeLocalRecords(records: StoredLocalRecord[]): void {
  window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(records.slice(0, MAX_LOCAL_SESSIONS)));
}

export function saveSessionToLocalBrowser(result: AuditSessionResult, existingId?: string): SavedLocalSessionMeta {
  const records = readLocalRecords();
  const id = existingId || `eg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const savedAt = new Date().toISOString();

  const nextRecords = [{ id, savedAt, session: result }, ...records.filter((r) => r.id !== id)];
  writeLocalRecords(nextRecords);

  return toMeta({ id, savedAt, session: result });
}

export function listLocalSessions(): SavedLocalSessionMeta[] {
  return readLocalRecords().map(toMeta);
}

export function loadLocalSessionById(id: string): AuditSessionResult | null {
  const found = readLocalRecords().find((r) => r.id === id);
  if (!found) return null;
  const validated = AuditSessionResultZod.safeParse(found.session);
  return validated.success ? validated.data : null;
}

export function deleteLocalSessionById(id: string): void {
  const records = readLocalRecords().filter((r) => r.id !== id);
  writeLocalRecords(records);
}

export function clearAllLocalSessions(): void {
  window.localStorage.removeItem(LOCAL_STORAGE_KEY);
}

function toMeta(rec: StoredLocalRecord): SavedLocalSessionMeta {
  return {
    id: rec.id,
    examTitle: rec.session.examTitle || '제목 없는 시험지',
    subject: rec.session.subject,
    grade: rec.session.grade,
    savedAt: rec.savedAt,
    totalItems: rec.session.audits.length,
    criticalCount: rec.session.audits.filter((a) => a.severity === 'CRITICAL').length,
    resolvedCount: rec.session.audits.filter((a) => a.resolved).length,
  };
}
