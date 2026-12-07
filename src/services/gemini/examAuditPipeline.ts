import {
  Stage1OutputZod,
  Stage2OutputZod,
  Stage3OutputZod,
  blueprintAnalysisJsonSchema,
  itemAuditResultJsonSchema,
  parsedExamItemsJsonSchema,
} from '../../schemas/examSchemas';
import type {
  AuditSessionResult,
  BlueprintReport,
  ExamItemAudit,
  ExamSetupConfig,
  ParsedExamItem,
  PipelineProgress,
  UploadedRemoteFile,
} from '../../types/examAudit';
import {
  normalizeItemNumber,
  parseAnswerKeyText,
  verifyExamMetadata,
} from '../pdf/examMetaVerifier';
import { maskPdfHeaderLocally } from '../pdf/pdfHeaderMasker';
import { reconcileAuditWithTeacherAnswer } from './answerMatcher';
import {
  DEFAULT_AUDIT_MODEL,
  INLINE_PDF_MAX_BYTES,
  callGeminiInteraction,
  isRateLimitError,
  parseJsonSafely,
  uploadLargeDocumentToFilesApi,
} from './geminiClient';

export interface RunAuditPipelineParams {
  file: File;
  config: ExamSetupConfig;
  onProgress: (progress: PipelineProgress) => void;
  onRemoteFileUploaded?: (remoteFile: UploadedRemoteFile) => void;
}

const BATCH_SIZE = 5;

/**
 * Gemini 3.5 Flash-Lite 3단계 정밀 출제 검토 파이프라인 실행
 * 1) 로컬 Canvas 헤더 마스킹 (학교명/학년/출제교사 제거)
 * 2) Stage 1: 원안지 PDF 문항 구조화 파싱 (thinking_level: minimal + JSON Schema)
 * 3) 결정론적 배점 100점·문항번호·정답 분포 검산
 * 4) Stage 2: 5문항 배치 블라인드 독립 풀이 + Python code_execution (thinking_level: high)
 *    - 출제자 정답표 비공개로 확증 편향 원천 차단 후 자동 대조 (불일치/복수정답 시 CRITICAL 승격)
 *    - 429 Rate Limit 시 순차 단일/소배치 폴백
 * 5) Stage 3: 이원목적분류표·성취기준 정합성 및 난이도 균형 검토 (thinking_level: medium)
 */
export async function runExamAuditPipeline({
  file,
  config,
  onProgress,
  onRemoteFileUploaded,
}: RunAuditPipelineParams): Promise<AuditSessionResult> {
  const model = config.model || DEFAULT_AUDIT_MODEL;

  // 0. 로컬 헤더 마스킹
  onProgress({
    stage: 'masking',
    message: config.maskHeaderEnabled
      ? '브라우저 로컬 Canvas에서 시험지 상단 학교·출제자 헤더를 마스킹하는 중...'
      : '원안지 PDF 데이터를 준비하는 중...',
    percent: 6,
  });

  const maskedDoc = await maskPdfHeaderLocally(
    file,
    {
      enabled: config.maskHeaderEnabled,
      topPercent: config.maskTopPercent,
      maskAllPages: config.maskAllPages,
    },
    (page, total) => {
      onProgress({
        stage: 'masking',
        message: `로컬 헤더 마스킹 및 PDF 재조립 중 (${page}/${total}쪽)...`,
        percent: 6 + Math.round((page / Math.max(total, 1)) * 10),
      });
    }
  );

  // 20MB 초과 PDF는 Files API 업로드, 20MB 이하는 인라인 전송
  let mediaBlock: Record<string, unknown>;
  if (maskedDoc.mimeType === 'application/pdf' && maskedDoc.bytes.byteLength > INLINE_PDF_MAX_BYTES) {
    onProgress({
      stage: 'uploading',
      message: '20MB 초과 원안지 PDF를 Gemini Files API로 임시 업로드하는 중...',
      percent: 18,
    });
    const remoteFile = await uploadLargeDocumentToFilesApi(
      config.apiKey,
      maskedDoc.bytes,
      maskedDoc.mimeType
    );
    onRemoteFileUploaded?.(remoteFile);
    mediaBlock = {
      type: 'document',
      uri: remoteFile.uri,
      mime_type: remoteFile.mimeType,
    };
  } else if (maskedDoc.mimeType === 'application/pdf') {
    mediaBlock = {
      type: 'document',
      data: maskedDoc.base64,
      mime_type: 'application/pdf',
    };
  } else {
    mediaBlock = {
      type: 'image',
      data: maskedDoc.base64,
      mime_type: maskedDoc.mimeType,
    };
  }

  // Stage 1: 문항·선지·도표 구조화 파싱 (thinking_level: minimal)
  onProgress({
    stage: 'stage1_parsing',
    message: 'Stage 1: 원안지에서 모든 문항·보기·배점·수식·도표를 구조화 파싱하는 중...',
    percent: 24,
  });

  const stage1Res = await callGeminiInteraction({
    apiKey: config.apiKey,
    model,
    thinkingLevel: 'minimal',
    jsonSchema: parsedExamItemsJsonSchema,
    systemInstruction:
      '당신은 대한민국 중·고등학교 지필평가 원안지 구조화 파서입니다. 수식은 정확히 LaTeX($...$)로 표기하고, 보기 번호는 "1"~"5" 숫자로 정규화하며, 그림·표의 모든 수치와 축 라벨을 누락 없이 figureDescription에 기록하십시오.',
    input: [
      {
        type: 'text',
        text: `첨부된 시험 원안지(총 ${maskedDoc.pageCount}쪽, 교과: ${config.subject}, 대상: ${config.grade})에서 모든 문항을 번호순으로 추출해 JSON으로 반환해줘.
각 문항의 번호(itemNumber), 페이지 번호(pageNumber), 문항 유형(객관식/단답형/서술형), 배점(points), 발문(stem), 보기(choices: 1~5), 단서 조건(conditions), 그림·도표 설명(figureDescription)을 누락 없이 정리해줘.`,
      },
      mediaBlock,
    ],
  });

  const parsedStage1 = Stage1OutputZod.parse(parseJsonSafely(stage1Res.outputText));
  const parsedItems: ParsedExamItem[] = parsedStage1.items.map((item) => ({
    ...item,
    itemNumber: normalizeItemNumber(item.itemNumber),
  }));

  if (parsedItems.length === 0) {
    throw new Error('원안지에서 문항을 추출하지 못했습니다. 선명한 PDF 또는 이미지인지 확인해 주세요.');
  }

  // 결정론적 1차 메타 검산
  const teacherAnswerMap = parseAnswerKeyText(config.answerKeyText);
  const metaVerification = verifyExamMetadata(parsedItems, teacherAnswerMap);

  // Stage 2: 5문항 배치 블라인드 독립 풀이 + Python Code Execution 검산 (thinking_level: high)
  const batches = chunkArray(parsedItems, BATCH_SIZE);
  const auditedItems: ExamItemAudit[] = [];
  let rateLimitFallbackActive = false;

  for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
    const batch = batches[bIdx];
    const progressBase = 36 + Math.round((bIdx / batches.length) * 44);
    onProgress({
      stage: 'stage2_auditing',
      message: `Stage 2: 블라인드 독립 풀이 및 Python 코드 검산 중 (배치 ${bIdx + 1}/${batches.length} · 문항 ${batch.map((i) => i.itemNumber).join(', ')})...`,
      percent: progressBase,
      currentBatch: bIdx + 1,
      totalBatches: batches.length,
      rateLimitFallbackActive,
    });

    try {
      const batchAudits = await auditItemBatch(
        batch,
        config,
        model,
        teacherAnswerMap,
        (attempt, waitMs) => {
          rateLimitFallbackActive = true;
          onProgress({
            stage: 'stage2_auditing',
            message: `API 요청 한도(429) 감지 — ${Math.round(waitMs / 1000)}초 대기 후 순차 재시도 (${attempt}회차)...`,
            percent: progressBase,
            currentBatch: bIdx + 1,
            totalBatches: batches.length,
            rateLimitFallbackActive: true,
          });
        }
      );
      auditedItems.push(...batchAudits);
    } catch (err) {
      if (isRateLimitError(err) && batch.length > 1) {
        // 429 발생 시 문항 단위 순차 폴백
        rateLimitFallbackActive = true;
        for (const singleItem of batch) {
          onProgress({
            stage: 'stage2_auditing',
            message: `429 순차 폴백 모드: ${singleItem.itemNumber}번 문항 단독 검산 중...`,
            percent: progressBase,
            currentBatch: bIdx + 1,
            totalBatches: batches.length,
            rateLimitFallbackActive: true,
          });
          const singleAudit = await auditItemBatch(
            [singleItem],
            config,
            model,
            teacherAnswerMap
          );
          auditedItems.push(...singleAudit);
        }
      } else {
        throw err;
      }
    }
  }

  // Stage 3: 이원목적분류표·성취기준 정합성 및 난이도 균형 검토 (thinking_level: medium)
  onProgress({
    stage: 'stage3_blueprint',
    message: 'Stage 3: 이원목적분류표·성취기준 정합성 및 난이도 균형을 분석하는 중...',
    percent: 86,
  });

  const stage3Res = await callGeminiInteraction({
    apiKey: config.apiKey,
    model,
    thinkingLevel: 'medium',
    jsonSchema: blueprintAnalysisJsonSchema,
    systemInstruction:
      '당신은 대한민국 중·고등학교 학업성적관리 및 교육과정 평가 전문가입니다. 2015/2022 개정 교육과정 성취기준과 이원목적분류표 관점에서 문항의 교육과정 이탈(선행 개념 출제), 단원 편중, 난이도 균형을 정밀 분석하십시오.',
    input: `교과: ${config.subject} (${config.grade})
시험명: ${config.examTitle || parsedStage1.examTitleDetected || '지필평가 원안지'}

[제출된 이원목적분류표 / 성취기준]
${config.blueprintText.trim() || '(별도 입력 없음 — 교과 및 학년 교육과정 성취기준을 바탕으로 단원 및 난이도를 추정 분석할 것)'}

[문항 요약 목록]
${JSON.stringify(
  parsedItems.map((it) => ({
    itemNumber: it.itemNumber,
    itemType: it.itemType,
    points: it.points,
    stemPreview: it.stem.slice(0, 260),
    conditions: it.conditions,
    figureDescription: it.figureDescription.slice(0, 140),
  }))
)}`,
  });

  const parsedStage3 = Stage3OutputZod.parse(parseJsonSafely(stage3Res.outputText));

  // Stage 3 결과를 문항별 ExamItemAudit에 병합
  const alignmentMap = new Map(
    parsedStage3.itemAlignments.map((al) => [normalizeItemNumber(al.itemNumber), al])
  );

  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;
  let highPoints = 0;
  let mediumPoints = 0;
  let lowPoints = 0;

  const finalAudits: ExamItemAudit[] = auditedItems.map((audit) => {
    const align = alignmentMap.get(audit.itemNumber);
    if (align) {
      if (align.estimatedDifficulty === '상') {
        highCount += 1;
        highPoints = Math.round((highPoints + audit.points) * 100) / 100;
      } else if (align.estimatedDifficulty === '하') {
        lowCount += 1;
        lowPoints = Math.round((lowPoints + audit.points) * 100) / 100;
      } else {
        mediumCount += 1;
        mediumPoints = Math.round((mediumPoints + audit.points) * 100) / 100;
      }

      const nextIssues = [...audit.issues];
      let nextSeverity = audit.severity;
      if (align.outOfScopeRisk && align.outOfScopeReason) {
        const hasScopeIssue = nextIssues.some((i) => i.category === '교육과정 이탈');
        if (!hasScopeIssue) {
          nextIssues.push({
            category: '교육과정 이탈',
            severity: 'WARNING',
            description: align.outOfScopeReason,
            problematicSpan: `성취기준: ${align.matchedStandard}`,
            suggestedFix: '해당 학년 교육과정 성취기준 범위 내의 개념·표현으로 문항을 조정하십시오.',
          });
          if (nextSeverity === 'PASS' || nextSeverity === 'INFO') {
            nextSeverity = 'WARNING';
          }
        }
      }

      return {
        ...audit,
        severity: nextSeverity,
        issues: nextIssues,
        curriculumAlignment: {
          matchedStandard: align.matchedStandard,
          outOfScopeRisk: align.outOfScopeRisk,
          outOfScopeReason: align.outOfScopeReason,
          estimatedDifficulty: align.estimatedDifficulty,
        },
      };
    }

    mediumCount += 1;
    mediumPoints = Math.round((mediumPoints + audit.points) * 100) / 100;
    return audit;
  });

  const blueprintReport: BlueprintReport = {
    overallComment: parsedStage3.overallComment,
    curriculumComplianceScore: parsedStage3.curriculumComplianceScore,
    difficultyBalanceComment: parsedStage3.difficultyBalanceComment,
    difficultyDistribution: {
      highCount,
      mediumCount,
      lowCount,
      highPoints,
      mediumPoints,
      lowPoints,
    },
    unitSummaries: parsedStage3.unitSummaries,
    outOfScopeAlerts: parsedStage3.outOfScopeAlerts,
    missingStandards: parsedStage3.missingStandards,
  };

  onProgress({
    stage: 'completed',
    message: `검토 완료 — 총 ${finalAudits.length}문항 분석 완료`,
    percent: 100,
    rateLimitFallbackActive,
  });

  return {
    examTitle: config.examTitle.trim() || parsedStage1.examTitleDetected || file.name.replace(/\.[^.]+$/, ''),
    subject: config.subject,
    grade: config.grade,
    reviewerName: config.reviewerName,
    authorName: config.authorName,
    auditedAt: new Date().toISOString(),
    modelUsed: model,
    parsedItems,
    audits: finalAudits,
    metaVerification,
    blueprintReport,
    isDemoData: false,
  };
}

async function auditItemBatch(
  batch: ParsedExamItem[],
  config: ExamSetupConfig,
  model: string,
  teacherAnswerMap: Record<string, string>,
  onRateLimitRetry?: (attempt: number, waitMs: number) => void
): Promise<ExamItemAudit[]> {
  const stage2Res = await callGeminiInteraction({
    apiKey: config.apiKey,
    model,
    thinkingLevel: 'high',
    enableCodeExecution: true,
    jsonSchema: itemAuditResultJsonSchema,
    onRateLimitRetry,
    systemInstruction:
      '당신은 대한민국 중·고등학교 지필평가 교차 검토 수석 검토관입니다. 출제자의 정답을 전혀 알지 못하는 블라인드 상태에서 각 문항을 독립적으로 완벽히 풀이하고, 모든 수치 계산·방정식·확률·단위 환산·도표 수치는 반드시 Python code_execution으로 직접 연산 검산하십시오. 확증 편향 없이 복수정답, 정답 없음, 계산 오류, 도표 불일치, 발문 모호성, 오탈자를 엄격하게 판별하십시오.',
    input: `교과: ${config.subject} (${config.grade})
아래 ${batch.length}개 문항을 출제자의 정답을 모르는 상태에서 독립적으로 풀이하고 검증해줘.
1. 수치 계산, 방정식, 확률, 물리/화학 단위 계산, 그래프 수치 확인이 필요한 문항은 반드시 Python code_execution으로 직접 계산 검증해줘.
2. 객관식 선지 1~5를 각각 참/거짓 판별하여 '복수정답 가능성' 또는 '정답 없음' 여부를 진단해줘.
3. 발문의 중의적 표현, 조건 누락, 오탈자, 문법 오류를 찾아 심각도(CRITICAL/WARNING/INFO)로 분류하고 구체적인 수정 제안(suggestedFix)을 작성해줘.
4. independentSolution에는 LaTeX 수식($...$)을 사용해 단계별 풀이를 명확히 작성해줘.

검토 대상 문항 JSON:
${JSON.stringify(batch)}`,
  });

  const parsedStage2 = Stage2OutputZod.parse(parseJsonSafely(stage2Res.outputText));
  const auditByNum = new Map(
    parsedStage2.audits.map((a) => [normalizeItemNumber(a.itemNumber), a])
  );

  return batch.map((item) => {
    const normNum = normalizeItemNumber(item.itemNumber);
    const rawAudit = auditByNum.get(normNum) ?? {
      itemNumber: normNum,
      aiDerivedAnswers: [],
      severity: 'WARNING' as const,
      independentSolution: '모델 응답에서 해당 문항의 풀이가 누락되었습니다. 재검토가 필요합니다.',
      codeVerificationSummary: null,
      issues: [
        {
          category: '기타' as const,
          severity: 'WARNING' as const,
          description: '배치 응답에서 해당 문항 검산 결과가 누락되었습니다.',
          problematicSpan: `${normNum}번 문항`,
          suggestedFix: '해당 문항을 수동으로 교차 검토해 주십시오.',
        },
      ],
    };

    const teacherAnswer = teacherAnswerMap[normNum] ?? teacherAnswerMap[item.itemNumber];
    return reconcileAuditWithTeacherAnswer(item, rawAudit, teacherAnswer, stage2Res.codeExecutionLog);
  });
}

function chunkArray<T>(list: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
}
