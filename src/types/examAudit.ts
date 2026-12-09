export type ApiTier = 'free' | 'paid' | 'institutional';

export type ItemType = '객관식' | '단답형' | '서술형';

export type AuditSeverity = 'CRITICAL' | 'WARNING' | 'INFO' | 'PASS';

export type IssueCategory =
  | '복수정답 의심'
  | '정답 없음/불일치'
  | '계산/수식 오류'
  | '도표/그림 불일치'
  | '발문 모호성'
  | '조건 누락'
  | '오탈자/문법'
  | '교육과정 이탈'
  | '기타';

export type DifficultyLevel = '상' | '중' | '하';

export interface ParsedExamChoice {
  label: string; // 예: "1", "2", "3", "4", "5"
  text: string;
}

export interface ParsedExamItem {
  itemNumber: string; // 예: "1", "2", "서술형 1"
  pageNumber: number; // 원안지 PDF 페이지 번호 (1-based)
  itemType: ItemType;
  points: number;
  stem: string; // 발문 (LaTeX 포함 가능)
  choices: ParsedExamChoice[];
  conditions: string; // 단서 조건 ("단, ~이다")
  figureDescription: string; // 그림/도표 설명
  hasVisualElement: boolean;
}

export interface AuditIssueDetail {
  category: IssueCategory;
  severity: Exclude<AuditSeverity, 'PASS'>;
  description: string;
  problematicSpan: string;
  suggestedFix: string;
}

export interface CurriculumAlignment {
  matchedStandard: string;
  outOfScopeRisk: boolean;
  outOfScopeReason?: string;
  estimatedDifficulty: DifficultyLevel;
}

export interface ExamItemAudit {
  itemNumber: string;
  pageNumber: number;
  itemType: ItemType;
  points: number;
  stem: string;
  teacherAnswer: string;
  aiDerivedAnswers: string[];
  answerMatchStatus: 'MATCH' | 'MISMATCH' | 'MULTIPLE_ANSWERS' | 'NO_ANSWER' | 'UNVERIFIED';
  severity: AuditSeverity;
  independentSolution: string; // KaTeX 수식 포함 독립 풀이
  codeVerificationLog: string | null; // Python code_execution 실행 코드 + 결과 요약
  issues: AuditIssueDetail[];
  curriculumAlignment?: CurriculumAlignment;
  resolved?: boolean; // 교사 수정 완료 체크 상태
  teacherNote?: string; // 교차 검토 교사 수정 메모
  visualImageAttached?: boolean; // Stage 2에서 마스킹된 도표·그림 페이지 이미지를 직접 첨부해 검산했는지 여부
  reAuditedAt?: string; // 단일 문항 정밀 재검산 시각 (ISO)
}

export interface BlueprintUnitSummary {
  unitName: string;
  standardCode: string;
  itemNumbers: string[];
  totalPoints: number;
  pointSharePercent: number;
  difficultyBreakdown: {
    high: number;
    medium: number;
    low: number;
  };
}

export interface OutOfScopeAlert {
  itemNumber: string;
  reason: string;
  suggestion: string;
}

export interface BlueprintReport {
  overallComment: string;
  curriculumComplianceScore: number; // 0~100
  difficultyBalanceComment: string;
  difficultyDistribution: {
    highCount: number;
    mediumCount: number;
    lowCount: number;
    highPoints: number;
    mediumPoints: number;
    lowPoints: number;
  };
  unitSummaries: BlueprintUnitSummary[];
  outOfScopeAlerts: OutOfScopeAlert[];
  missingStandards: string[];
}

export interface MetaVerificationIssue {
  code:
    | 'TOTAL_SCORE_MISMATCH'
    | 'DUPLICATE_ITEM_NUMBER'
    | 'MISSING_ITEM_NUMBER'
    | 'MISSING_TEACHER_ANSWER'
    | 'ANSWER_BIAS_WARNING'
    | 'INVALID_POINTS'
    | 'BLUEPRINT_POINTS_MISMATCH'
    | 'BLUEPRINT_ITEM_COUNT_MISMATCH';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  message: string;
  relatedItems: string[];
}

export interface BlueprintItemExpectation {
  itemNumber: string;
  expectedPoints?: number;
  expectedAnswer?: string;
  unitName?: string;
  standardCode?: string;
  expectedDifficulty?: DifficultyLevel;
}

export interface BlueprintPointMismatch {
  itemNumber: string;
  examPoints: number;
  blueprintPoints: number;
}

export interface AnswerChoiceDistribution {
  choice: string;
  count: number;
  percentage: number;
  isBiased: boolean;
}

export interface ExamMetaVerification {
  totalItems: number;
  objectiveCount: number;
  subjectiveCount: number;
  totalPoints: number;
  objectivePoints: number;
  subjectivePoints: number;
  isTotalExactly100: boolean;
  scoreDeltaFrom100: number;
  duplicateItemNumbers: string[];
  missingSequenceNumbers: number[];
  missingAnswerItems: string[];
  choiceDistribution: AnswerChoiceDistribution[];
  blueprintPointMismatches?: BlueprintPointMismatch[];
  issues: MetaVerificationIssue[];
}

export interface NormalizedPdfRect {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

export interface CustomMaskRect extends NormalizedPdfRect {
  id: string;
  page: number | 'all';
  label: string;
}

export interface RoiCropSelection {
  pageNumber: number;
  rect: NormalizedPdfRect;
  previewDataUrl: string;
  base64Jpeg: string;
}

export interface ExamSetupConfig {
  examTitle: string;
  subject: string;
  grade: string;
  reviewerName: string;
  authorName: string;
  apiKey: string;
  apiTier: ApiTier;
  model: string;
  maskHeaderEnabled: boolean;
  maskTopPercent: number; // 5 ~ 30%
  maskAllPages: boolean;
  maskFooterEnabled: boolean;
  maskFooterPercent: number; // 4 ~ 20%
  customMaskBoxes: CustomMaskRect[];
  answerKeyText: string; // "1: 3\n2: 5\n서술형 1: x=2" 또는 CSV
  blueprintText: string; // 이원목적분류표 / 성취기준 텍스트
  blueprintExpectations: BlueprintItemExpectation[];
}

export type ItemDiffStatus =
  | 'RESOLVED'
  | 'PERSISTING'
  | 'NEW_ISSUE'
  | 'REGRESSED'
  | 'IMPROVED'
  | 'UNCHANGED_PASS';

export interface ItemDiffEntry {
  itemNumber: string;
  pageNumber: number;
  status: ItemDiffStatus;
  beforeSeverity: AuditSeverity | null;
  afterSeverity: AuditSeverity | null;
  beforePoints: number | null;
  afterPoints: number | null;
  beforeTeacherAnswer: string;
  afterTeacherAnswer: string;
  resolvedIssues: string[];
  persistingIssues: string[];
  newIssues: string[];
}

export interface SessionDiffReport {
  baselineTitle: string;
  baselineAuditedAt: string;
  currentTitle: string;
  currentAuditedAt: string;
  summary: {
    resolvedCount: number;
    persistingCount: number;
    newIssueCount: number;
    regressedCount: number;
    improvedCount: number;
    scoreBefore: number;
    scoreAfter: number;
    criticalBefore: number;
    criticalAfter: number;
  };
  entries: ItemDiffEntry[];
}

export type PipelineStage =
  | 'idle'
  | 'masking'
  | 'uploading'
  | 'stage1_parsing'
  | 'stage2_auditing'
  | 'stage3_blueprint'
  | 'completed'
  | 'error';

export interface PipelineProgress {
  stage: PipelineStage;
  message: string;
  percent: number;
  currentBatch?: number;
  totalBatches?: number;
  rateLimitFallbackActive?: boolean;
}

export interface UploadedRemoteFile {
  name: string;
  uri: string;
  mimeType: string;
  uploadedAt: string;
}

export interface AuditSessionResult {
  examTitle: string;
  subject: string;
  grade: string;
  reviewerName: string;
  authorName: string;
  auditedAt: string;
  modelUsed: string;
  parsedItems: ParsedExamItem[];
  audits: ExamItemAudit[];
  metaVerification: ExamMetaVerification;
  blueprintReport: BlueprintReport | null;
  visualVerifiedPages?: number[];
  isDemoData?: boolean;
}

export interface ExamGuardSessionFile {
  app: 'exam-guard';
  schemaVersion: 1;
  exportedAt: string;
  session: AuditSessionResult;
}

export interface SavedLocalSessionMeta {
  id: string;
  examTitle: string;
  subject: string;
  grade: string;
  savedAt: string;
  totalItems: number;
  criticalCount: number;
  resolvedCount: number;
}
