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
  CurriculumAlignment,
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
import { extractMaskedPageImages, maskPdfHeaderLocally } from '../pdf/pdfHeaderMasker';
import { reconcileAuditWithTeacherAnswer } from './answerMatcher';
import { buildStage2MultimodalInput } from './stage2PromptBuilder';
import {
  DEFAULT_AUDIT_MODEL,
  INLINE_PDF_MAX_BYTES,
  callGeminiInteraction,
  isRateLimitError,
  parseJsonSafely,
  uploadLargeDocumentToFilesApi,
} from './geminiClient';

export { buildStage2MultimodalInput };

export interface RunAuditPipelineParams {
  file: File;
  config: ExamSetupConfig;
  onProgress: (progress: PipelineProgress) => void;
  onRemoteFileUploaded?: (remoteFile: UploadedRemoteFile) => void;
  onPageImagesReady?: (pageImages: Record<number, string>) => void;
}

export interface ReAuditSingleItemParams {
  item: ParsedExamItem;
  file: File | null;
  config: ExamSetupConfig;
  updatedTeacherAnswer: string;
  customInstruction?: string;
  cachedPageImage?: string;
  croppedRoiBase64?: string;
  existingAlignment?: CurriculumAlignment;
  existingTeacherNote?: string;
}

const BATCH_SIZE = 5;

/**
 * Gemini 3.5 Flash-Lite 3단계 정밀 출제 검토 파이프라인 실행
 */
export async function runExamAuditPipeline({
  file,
  config,
  onProgress,
  onRemoteFileUploaded,
  onPageImagesReady,
}: RunAuditPipelineParams): Promise<AuditSessionResult> {
  const model = config.model || DEFAULT_AUDIT_MODEL;
  const maskOptions = {
    enabled: config.maskHeaderEnabled,
    topPercent: config.maskTopPercent,
    maskAllPages: config.maskAllPages,
    footerEnabled: config.maskFooterEnabled,
    footerBottomPercent: config.maskFooterPercent,
    customMaskBoxes: config.customMaskBoxes,
  };

  // 0. 로컬 헤더 마스킹 & 페이지 이미지 생성
  onProgress({
    stage: 'masking',
    message: config.maskHeaderEnabled
      ? '브라우저 로컬 Canvas에서 시험지 상단 학교·출제자 헤더를 마스킹하는 중...'
      : '원안지 PDF 데이터를 준비하는 중...',
    percent: 6,
  });

  const maskedDoc = await maskPdfHeaderLocally(file, maskOptions, (page, total) => {
    onProgress({
      stage: 'masking',
      message: `로컬 헤더 마스킹 및 PDF 재조립 중 (${page}/${total}쪽)...`,
      percent: 6 + Math.round((page / Math.max(total, 1)) * 10),
    });
  });

  const pageImages: Record<number, string> = { ...maskedDoc.pageImages };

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
      '당신은 대한민국 중·고등학교 지필평가 원안지 구조화 파서입니다. 수식은 정확히 LaTeX($...$)로 표기하고, 보기 번호는 "1"~"5" 숫자로 정규화하며, 그림·표·그래프가 포함된 문항은 반드시 hasVisualElement를 true로 설정하고 모든 수치와 축 라벨을 figureDescription에 기록하십시오.',
    input: [
      {
        type: 'text',
        text: `첨부된 시험 원안지(총 ${maskedDoc.pageCount}쪽, 교과: ${config.subject}, 대상: ${config.grade})에서 모든 문항을 번호순으로 추출해 JSON으로 반환해줘.
각 문항의 번호(itemNumber), 페이지 번호(pageNumber), 문항 유형(객관식/단답형/서술형), 배점(points), 발문(stem), 보기(choices: 1~5), 단서 조건(conditions), 그림·도표 설명(figureDescription), 도표·그림 포함 여부(hasVisualElement)를 누락 없이 정리해줘.`,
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

  // 마스킹 OFF 상태였더라도 도표·그림 포함 페이지 이미지는 Stage 2 멀티모달 검산을 위해 추출
  const missingVisualPages = Array.from(
    new Set(
      parsedItems
        .filter((it) => it.hasVisualElement && !pageImages[it.pageNumber])
        .map((it) => it.pageNumber)
    )
  );
  if (missingVisualPages.length > 0) {
    const extracted = await extractMaskedPageImages(file, missingVisualPages, maskOptions);
    Object.assign(pageImages, extracted);
  }
  onPageImagesReady?.(pageImages);

  // 결정론적 1차 메타 검산 (이원목적분류표 배점 교차 검산 포함)
  const teacherAnswerMap = parseAnswerKeyText(config.answerKeyText);
  const metaVerification = verifyExamMetadata(
    parsedItems,
    teacherAnswerMap,
    config.blueprintExpectations
  );

  // Stage 2: 5문항 배치 블라인드 독립 풀이 + 도표 이미지 멀티모달 + Python Code Execution 검산
  const batches = chunkArray(parsedItems, BATCH_SIZE);
  const auditedItems: ExamItemAudit[] = [];
  const visualVerifiedPageSet = new Set<number>();
  let rateLimitFallbackActive = false;

  for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
    const batch = batches[bIdx];
    const progressBase = 36 + Math.round((bIdx / batches.length) * 44);
    const batchVisualCount = new Set(
      batch.filter((it) => it.hasVisualElement && pageImages[it.pageNumber]).map((it) => it.pageNumber)
    ).size;

    onProgress({
      stage: 'stage2_auditing',
      message: `Stage 2: 블라인드 독립 풀이·Python 검산 중 (배치 ${bIdx + 1}/${batches.length} · 문항 ${batch
        .map((i) => i.itemNumber)
        .join(', ')}${batchVisualCount > 0 ? ` · 도표 이미지 ${batchVisualCount}쪽 첨부` : ''})...`,
      percent: progressBase,
      currentBatch: bIdx + 1,
      totalBatches: batches.length,
      rateLimitFallbackActive,
    });

    try {
      const { audits: batchAudits, attachedPages } = await auditItemBatch(
        batch,
        config,
        model,
        teacherAnswerMap,
        pageImages,
        undefined,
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
      attachedPages.forEach((p) => visualVerifiedPageSet.add(p));
      auditedItems.push(...batchAudits);
    } catch (err) {
      if (isRateLimitError(err) && batch.length > 1) {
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
          const { audits: singleAudit, attachedPages } = await auditItemBatch(
            [singleItem],
            config,
            model,
            teacherAnswerMap,
            pageImages
          );
          attachedPages.forEach((p) => visualVerifiedPageSet.add(p));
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
    message: `검토 완료 — 총 ${finalAudits.length}문항 분석 완료${
      visualVerifiedPageSet.size > 0 ? ` (도표·그림 ${visualVerifiedPageSet.size}쪽 이미지 대조 포함)` : ''
    }`,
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
    visualVerifiedPages: Array.from(visualVerifiedPageSet).sort((a, b) => a - b),
    isDemoData: false,
  };
}

/**
 * 단일 문항 정밀 재검산:
 * - 전체 시험지를 다시 파싱하지 않고 특정 1개 문항만 thinking_level="high" + code_execution +
 *   해당 페이지 마스킹 이미지 첨부로 즉시 재검증합니다.
 */
export async function reAuditSingleItem({
  item,
  file,
  config,
  updatedTeacherAnswer,
  customInstruction,
  cachedPageImage,
  croppedRoiBase64,
  existingAlignment,
  existingTeacherNote,
}: ReAuditSingleItemParams): Promise<ExamItemAudit> {
  const model = config.model || DEFAULT_AUDIT_MODEL;
  const pageImages: Record<number, string> = {};

  if (cachedPageImage) {
    pageImages[item.pageNumber] = cachedPageImage;
  } else if (file) {
    const extracted = await extractMaskedPageImages(file, [item.pageNumber], {
      enabled: config.maskHeaderEnabled,
      topPercent: config.maskTopPercent,
      maskAllPages: config.maskAllPages,
      footerEnabled: config.maskFooterEnabled,
      footerBottomPercent: config.maskFooterPercent,
      customMaskBoxes: config.customMaskBoxes,
    });
    Object.assign(pageImages, extracted);
  }

  const teacherMap: Record<string, string> = updatedTeacherAnswer.trim()
    ? { [normalizeItemNumber(item.itemNumber)]: updatedTeacherAnswer.trim() }
    : {};

  const { audits, attachedPages } = await auditItemBatch(
    [item],
    config,
    model,
    teacherMap,
    pageImages,
    {
      forceAttachPageImages: true,
      customInstruction,
      croppedRoiBase64,
    }
  );

  const nextAudit = audits[0];
  return {
    ...nextAudit,
    curriculumAlignment: existingAlignment,
    teacherNote: existingTeacherNote,
    visualImageAttached: attachedPages.includes(item.pageNumber) || Boolean(croppedRoiBase64),
    reAuditedAt: new Date().toISOString(),
    resolved: false,
  };
}

async function auditItemBatch(
  batch: ParsedExamItem[],
  config: ExamSetupConfig,
  model: string,
  teacherAnswerMap: Record<string, string>,
  pageImages: Record<number, string>,
  options?: {
    forceAttachPageImages?: boolean;
    customInstruction?: string;
    croppedRoiBase64?: string;
  },
  onRateLimitRetry?: (attempt: number, waitMs: number) => void
): Promise<{ audits: ExamItemAudit[]; attachedPages: number[] }> {
  const { input, attachedPages, hasCroppedRoi } = buildStage2MultimodalInput(
    batch,
    config,
    pageImages,
    options
  );
  const attachedSet = new Set(attachedPages);

  const stage2Res = await callGeminiInteraction({
    apiKey: config.apiKey,
    model,
    thinkingLevel: 'high',
    enableCodeExecution: true,
    jsonSchema: itemAuditResultJsonSchema,
    onRateLimitRetry,
    systemInstruction:
      '당신은 대한민국 중·고등학교 지필평가 교차 검토 수석 검토관입니다. 출제자의 정답을 전혀 알지 못하는 블라인드 상태에서 각 문항을 독립적으로 완벽히 풀이하고, 모든 수치 계산·방정식·확률·단위 환산·도표 수치는 반드시 Python code_execution으로 직접 연산 검산하십시오. 원안지 페이지 이미지가 함께 첨부된 경우 그래프 축·눈금·도형 수치까지 육안 판독하여 발문과의 불일치를 엄격하게 판별하십시오.',
    input,
  });

  const parsedStage2 = Stage2OutputZod.parse(parseJsonSafely(stage2Res.outputText));
  const auditByNum = new Map(
    parsedStage2.audits.map((a) => [normalizeItemNumber(a.itemNumber), a])
  );

  const audits = batch.map((item) => {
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
    const reconciled = reconcileAuditWithTeacherAnswer(
      item,
      rawAudit,
      teacherAnswer,
      stage2Res.codeExecutionLog
    );

    return {
      ...reconciled,
      visualImageAttached:
        hasCroppedRoi ||
        (attachedSet.has(item.pageNumber) &&
          Boolean(options?.forceAttachPageImages || item.hasVisualElement)),
    };
  });

  return { audits, attachedPages };
}

function chunkArray<T>(list: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
}
