import {
  RubricAuditOutputZod,
  Stage1OutputZod,
  Stage2OutputZod,
  Stage3OutputZod,
  blueprintAnalysisJsonSchema,
  itemAuditResultJsonSchema,
  parsedExamItemsJsonSchema,
  rubricAuditJsonSchema,
} from '../../schemas/examSchemas';
import type {
  AuditSessionResult,
  BlueprintReport,
  CurriculumAlignment,
  DoubleCheckResult,
  ExamItemAudit,
  ExamSetupConfig,
  ParsedExamItem,
  PipelineProgress,
  RubricAuditReport,
  UploadedRemoteFile,
} from '../../types/examAudit';
import { parseExamDraftHwpx } from '../import/hwpxExamParser';
import {
  normalizeItemNumber,
  parseAnswerKeyText,
  verifyExamMetadata,
} from '../pdf/examMetaVerifier';
import { extractMaskedPageImages, maskPdfHeaderLocally } from '../pdf/pdfHeaderMasker';
import { planPdfPageChunks, splitPdfBytesIntoChunks } from '../pdf/pdfPageChunker';
import { canonicalizeComparableAnswer, reconcileAuditWithTeacherAnswer } from './answerMatcher';
import {
  AuditAbortedError,
  DEFAULT_AUDIT_MODEL,
  DOUBLE_CHECK_MODEL,
  INLINE_PDF_MAX_BYTES,
  callGeminiInteraction,
  isAbortError,
  isRateLimitError,
  parseJsonSafely,
  uploadLargeDocumentToFilesApi,
} from './geminiClient';
import { buildStage2MultimodalInput } from './stage2PromptBuilder';
import { SUBJECT_PROFILES, inferSubjectProfile } from './subjectProfiles';

export { buildStage2MultimodalInput };

export interface RunAuditPipelineParams {
  file: File;
  config: ExamSetupConfig;
  signal?: AbortSignal;
  onProgress: (progress: PipelineProgress) => void;
  onPartialResult?: (partial: AuditSessionResult) => void;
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

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new AuditAbortedError();
  }
}

/**
 * Gemini 3.5 Flash-Lite 정밀 출제 검토 파이프라인 실행:
 * - `.hwpx` 원안지: OCR 없이 클라이언트 직접 파싱으로 Stage 1 즉시 통과
 * - >8쪽 대용량 PDF: 5쪽 단위 자동 청킹 파싱 후 병합
 * - Stage 2: 교과별 특화 프로필 + 5문항 배치 블라인드 풀이 + 도표 이미지 + Python 검산 + 배치별 점진 결과 노출
 * - AbortController 중단 시 이미 완료된 배치 검토 결과를 보존
 * - Stage 3: 이원목적분류표·성취기준 + 문항 간 단서 누설(Clueing) 교차 탐지
 * - Stage 4: 서술형 채점기준표(루브릭) 정밀 감사 + 가상 학생 답안 3종 모의 채점
 * - (선택) CRITICAL 문항 상위 모델(gemini-4-hydrogen) 자동 더블체크
 */
export async function runExamAuditPipeline({
  file,
  config,
  signal,
  onProgress,
  onPartialResult,
  onRemoteFileUploaded,
  onPageImagesReady,
}: RunAuditPipelineParams): Promise<AuditSessionResult> {
  const model = config.model || DEFAULT_AUDIT_MODEL;
  const profileId = config.subjectProfile || inferSubjectProfile(config.subject);
  const isHwpxSource = file.name.toLowerCase().endsWith('.hwpx');
  const isImageSource = file.type.startsWith('image/');
  const sourceFormat: 'pdf' | 'image' | 'hwpx' = isHwpxSource
    ? 'hwpx'
    : isImageSource
      ? 'image'
      : 'pdf';

  const maskOptions = {
    enabled: config.maskHeaderEnabled,
    topPercent: config.maskTopPercent,
    maskAllPages: config.maskAllPages,
    footerEnabled: config.maskFooterEnabled,
    footerBottomPercent: config.maskFooterPercent,
    customMaskBoxes: config.customMaskBoxes,
  };

  let parsedItems: ParsedExamItem[] = [];
  let detectedTitle = '';
  const pageImages: Record<number, string> = {};

  throwIfAborted(signal);

  if (isHwpxSource) {
    // .hwpx 원안지 직접 파싱 (OCR 오차 0%, 로컬 즉시 추출)
    onProgress({
      stage: 'stage1_parsing',
      message: 'Stage 1: 한글(.hwpx) 원안지 본문·수식·배점을 OCR 없이 직접 추출하는 중...',
      percent: 20,
    });
    const hwpxParsed = await parseExamDraftHwpx(await file.arrayBuffer());
    parsedItems = hwpxParsed.items;
    detectedTitle = hwpxParsed.detectedTitle;
  } else {
    // PDF / 이미지: 로컬 헤더·꼬리말·자유 마스킹 & 페이지 이미지 생성
    onProgress({
      stage: 'masking',
      message: config.maskHeaderEnabled
        ? '브라우저 로컬 Canvas에서 학교·출제자 보안 영역을 마스킹하는 중...'
        : '원안지 PDF 데이터를 준비하는 중...',
      percent: 6,
    });

    const maskedDoc = await maskPdfHeaderLocally(file, maskOptions, (page, total) => {
      onProgress({
        stage: 'masking',
        message: `로컬 보안 마스킹 및 PDF 재조립 중 (${page}/${total}쪽)...`,
        percent: 6 + Math.round((page / Math.max(total, 1)) * 10),
      });
    });

    throwIfAborted(signal);
    Object.assign(pageImages, maskedDoc.pageImages);

    // Stage 1: >8쪽 대용량 PDF는 5쪽 단위 분할 청킹 파싱
    const chunkPlans =
      maskedDoc.mimeType === 'application/pdf' ? planPdfPageChunks(maskedDoc.pageCount) : [];

    if (maskedDoc.mimeType === 'application/pdf' && chunkPlans.length > 1) {
      const pdfChunks = await splitPdfBytesIntoChunks(maskedDoc.bytes, chunkPlans);
      const mergedItems: ParsedExamItem[] = [];
      const seenItemNums = new Set<string>();

      for (let cIdx = 0; cIdx < pdfChunks.length; cIdx += 1) {
        throwIfAborted(signal);
        const chunk = pdfChunks[cIdx];
        onProgress({
          stage: 'stage1_parsing',
          message: `Stage 1 (대용량 분할 파싱 ${cIdx + 1}/${pdfChunks.length}): ${chunk.startPage}~${chunk.endPage}쪽 문항 추출 중...`,
          percent: 18 + Math.round((cIdx / pdfChunks.length) * 14),
        });

        const mediaBlock = await prepareDocumentBlock(
          chunk.bytes,
          chunk.base64,
          'application/pdf',
          config.apiKey,
          onRemoteFileUploaded
        );

        const chunkRes = await callStage1Parser({
          apiKey: config.apiKey,
          model,
          subject: config.subject,
          grade: config.grade,
          pageInfo: `원본 ${chunk.startPage}~${chunk.endPage}쪽 (청크 내 1~${chunk.endPage - chunk.startPage + 1}쪽)`,
          mediaBlock,
          signal,
        });

        if (!detectedTitle && chunkRes.examTitleDetected) {
          detectedTitle = chunkRes.examTitleDetected;
        }

        for (const it of chunkRes.items) {
          const normNum = normalizeItemNumber(it.itemNumber);
          if (seenItemNums.has(normNum)) continue;
          seenItemNums.add(normNum);
          // 청크 상대 페이지 번호를 원본 PDF 페이지 번호로 보정
          const adjustedPage =
            it.pageNumber >= chunk.startPage && it.pageNumber <= chunk.endPage
              ? it.pageNumber
              : Math.min(chunk.endPage, chunk.startPage + Math.max(0, it.pageNumber - 1));
          mergedItems.push({
            ...it,
            itemNumber: normNum,
            pageNumber: adjustedPage,
          });
        }
      }
      parsedItems = mergedItems;
    } else {
      let mediaBlock: Record<string, unknown>;
      if (maskedDoc.mimeType === 'application/pdf') {
        if (maskedDoc.bytes.byteLength > INLINE_PDF_MAX_BYTES) {
          onProgress({
            stage: 'uploading',
            message: '20MB 초과 원안지 PDF를 Gemini Files API로 임시 업로드하는 중...',
            percent: 18,
          });
        }
        mediaBlock = await prepareDocumentBlock(
          maskedDoc.bytes,
          maskedDoc.base64,
          'application/pdf',
          config.apiKey,
          onRemoteFileUploaded
        );
      } else {
        mediaBlock = {
          type: 'image',
          data: maskedDoc.base64,
          mime_type: maskedDoc.mimeType,
        };
      }

      onProgress({
        stage: 'stage1_parsing',
        message: 'Stage 1: 원안지에서 모든 문항·보기·배점·수식·도표를 구조화 파싱하는 중...',
        percent: 24,
      });

      const parsedStage1 = await callStage1Parser({
        apiKey: config.apiKey,
        model,
        subject: config.subject,
        grade: config.grade,
        pageInfo: `총 ${maskedDoc.pageCount}쪽`,
        mediaBlock,
        signal,
      });
      detectedTitle = parsedStage1.examTitleDetected ?? '';
      parsedItems = parsedStage1.items.map((item) => ({
        ...item,
        itemNumber: normalizeItemNumber(item.itemNumber),
      }));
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
  }

  if (parsedItems.length === 0) {
    throw new Error('원안지에서 문항을 추출하지 못했습니다. 선명한 PDF, 이미지 또는 .hwpx 파일인지 확인해 주세요.');
  }

  const resolvedTitle =
    config.examTitle.trim() || detectedTitle || file.name.replace(/\.[^.]+$/, '');

  // 결정론적 1차 메타 검산 (이원목적분류표 배점 교차 검산 포함)
  const teacherAnswerMap = parseAnswerKeyText(config.answerKeyText);
  const metaVerification = verifyExamMetadata(
    parsedItems,
    teacherAnswerMap,
    config.blueprintExpectations
  );

  // Stage 2: 5문항 배치 블라인드 독립 풀이 + 교과 프로필 + 도표 이미지 + Python 검산 (점진 렌더링 & Abort 보존)
  const batches = chunkArray(parsedItems, BATCH_SIZE);
  const auditedItems: ExamItemAudit[] = [];
  const visualVerifiedPageSet = new Set<number>();
  let rateLimitFallbackActive = false;

  const emitPartial = (isPartial: boolean) => {
    if (!onPartialResult || auditedItems.length === 0) return;
    onPartialResult({
      examTitle: resolvedTitle,
      subject: config.subject,
      subjectProfile: profileId,
      grade: config.grade,
      reviewerName: config.reviewerName,
      authorName: config.authorName,
      auditedAt: new Date().toISOString(),
      modelUsed: model,
      parsedItems,
      audits: [...auditedItems],
      metaVerification,
      blueprintReport: null,
      rubricAuditReport: null,
      visualVerifiedPages: Array.from(visualVerifiedPageSet).sort((a, b) => a - b),
      sourceFormat,
      isPartial,
      isDemoData: false,
    });
  };

  for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
    if (signal?.aborted) {
      return buildAbortedResult();
    }

    const batch = batches[bIdx];
    const progressBase = 34 + Math.round((bIdx / batches.length) * 42);
    const batchVisualCount = new Set(
      batch.filter((it) => it.hasVisualElement && pageImages[it.pageNumber]).map((it) => it.pageNumber)
    ).size;

    onProgress({
      stage: 'stage2_auditing',
      message: `Stage 2 [${SUBJECT_PROFILES[profileId].shortLabel}]: 블라인드 독립 풀이 검산 중 (배치 ${
        bIdx + 1
      }/${batches.length} · 문항 ${batch.map((i) => i.itemNumber).join(', ')}${
        batchVisualCount > 0 ? ` · 도표 이미지 ${batchVisualCount}쪽` : ''
      })...`,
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
        { signal },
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
      emitPartial(true);
    } catch (err) {
      if (isAbortError(err)) {
        return buildAbortedResult();
      }
      if (isRateLimitError(err) && batch.length > 1) {
        rateLimitFallbackActive = true;
        for (const singleItem of batch) {
          if (signal?.aborted) return buildAbortedResult();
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
            pageImages,
            { signal }
          );
          attachedPages.forEach((p) => visualVerifiedPageSet.add(p));
          auditedItems.push(...singleAudit);
          emitPartial(true);
        }
      } else {
        throw err;
      }
    }
  }

  function buildAbortedResult(): AuditSessionResult {
    onProgress({
      stage: 'aborted',
      message: `검토 중단됨 — 완료된 ${auditedItems.length}/${parsedItems.length}문항의 검산 결과를 보존했습니다.`,
      percent: Math.round((auditedItems.length / Math.max(parsedItems.length, 1)) * 100),
      rateLimitFallbackActive,
    });
    return {
      examTitle: resolvedTitle,
      subject: config.subject,
      subjectProfile: profileId,
      grade: config.grade,
      reviewerName: config.reviewerName,
      authorName: config.authorName,
      auditedAt: new Date().toISOString(),
      modelUsed: model,
      parsedItems,
      audits: auditedItems,
      metaVerification,
      blueprintReport: null,
      rubricAuditReport: null,
      visualVerifiedPages: Array.from(visualVerifiedPageSet).sort((a, b) => a - b),
      sourceFormat,
      isPartial: true,
      isDemoData: false,
    };
  }

  if (signal?.aborted) return buildAbortedResult();

  // Stage 3: 이원목적분류표·성취기준 정합성 + 문항 간 단서 누설(Clueing) 교차 탐지
  onProgress({
    stage: 'stage3_blueprint',
    message: 'Stage 3: 이원목적분류표·성취기준 정합성 및 문항 간 단서 누설(Clueing)을 교차 점검하는 중...',
    percent: 80,
  });

  let blueprintReport: BlueprintReport | null = null;
  let finalAudits: ExamItemAudit[] = [...auditedItems];

  try {
    const stage3Res = await callGeminiInteraction({
      apiKey: config.apiKey,
      model,
      thinkingLevel: 'medium',
      jsonSchema: blueprintAnalysisJsonSchema,
      signal,
      systemInstruction:
        '당신은 대한민국 중·고등학교 학업성적관리 및 교육과정 평가 전문가입니다. 2015/2022 개정 교육과정 성취기준과 이원목적분류표 관점에서 문항의 교육과정 이탈(선행 개념 출제), 단원 편중, 난이도 균형, 그리고 시험지 내 앞뒤 문항 간 단서 누설(Clueing: 한 문항의 지문/보기가 다른 문항 정답을 직접 암시)을 정밀 분석하십시오.',
      input: `교과: ${config.subject} (${config.grade})
시험명: ${resolvedTitle}

[제출된 이원목적분류표 / 성취기준]
${config.blueprintText.trim() || '(별도 입력 없음 — 교과 및 학년 교육과정 성취기준을 바탕으로 단원 및 난이도를 추정 분석할 것)'}

[문항 요약 목록]
${JSON.stringify(
  parsedItems.map((it) => ({
    itemNumber: it.itemNumber,
    itemType: it.itemType,
    points: it.points,
    stemPreview: it.stem.slice(0, 260),
    choicesPreview: it.choices.map((c) => `${c.label}:${c.text}`).join(' / ').slice(0, 180),
    conditions: it.conditions,
    figureDescription: it.figureDescription.slice(0, 140),
  }))
)}`,
    });

    const parsedStage3 = Stage3OutputZod.parse(parseJsonSafely(stage3Res.outputText));
    const alignmentMap = new Map(
      parsedStage3.itemAlignments.map((al) => [normalizeItemNumber(al.itemNumber), al])
    );

    let highCount = 0;
    let mediumCount = 0;
    let lowCount = 0;
    let highPoints = 0;
    let mediumPoints = 0;
    let lowPoints = 0;

    finalAudits = auditedItems.map((audit) => {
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

    blueprintReport = {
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
      clueingAlerts: parsedStage3.clueingAlerts,
    };
  } catch (err) {
    if (isAbortError(err)) return buildAbortedResult();
    throw err;
  }

  // Stage 4: 서술형·논술형 채점기준표(루브릭) 정밀 감사 (채점기준표 입력 시 또는 서술형 문항 존재 시)
  let rubricAuditReport: RubricAuditReport | null = null;
  const subjectiveItems = parsedItems.filter((it) => it.itemType !== '객관식');
  if (!signal?.aborted && (config.rubricText.trim() || subjectiveItems.length > 0)) {
    onProgress({
      stage: 'stage4_rubric',
      message: 'Stage 4: 서술형 채점기준표 공정성 감사 및 가상 학생 답안 3종 모의 채점 중...',
      percent: 90,
    });
    try {
      rubricAuditReport = await runRubricAuditStage({
        apiKey: config.apiKey,
        model,
        subject: config.subject,
        grade: config.grade,
        subjectiveItems: subjectiveItems.length > 0 ? subjectiveItems : parsedItems.slice(-2),
        rubricText: config.rubricText,
        signal,
      });
    } catch (err) {
      if (isAbortError(err)) return buildAbortedResult();
      // 루브릭 감사 실패는 전체 파이프라인을 중단시키지 않고 null로 안전 폴백
      rubricAuditReport = null;
    }
  }

  // 선택: CRITICAL 문항 상위 모델(gemini-4-hydrogen) 자동 더블체크
  if (!signal?.aborted && config.autoDoubleCheckCritical) {
    const criticalAudits = finalAudits.filter((a) => a.severity === 'CRITICAL').slice(0, 5);
    if (criticalAudits.length > 0) {
      onProgress({
        stage: 'double_checking',
        message: `CRITICAL ${criticalAudits.length}건에 대해 상위 모델(${DOUBLE_CHECK_MODEL}) 2차 교차 더블체크 수행 중...`,
        percent: 95,
      });
      for (const crit of criticalAudits) {
        if (signal?.aborted) break;
        const parsedItem = parsedItems.find((p) => p.itemNumber === crit.itemNumber);
        if (!parsedItem) continue;
        try {
          const dc = await doubleCheckCriticalItem({
            item: parsedItem,
            firstPassAudit: crit,
            config,
            cachedPageImage: pageImages[parsedItem.pageNumber],
            signal,
          });
          finalAudits = finalAudits.map((a) =>
            a.itemNumber === crit.itemNumber ? { ...a, doubleCheck: dc } : a
          );
        } catch {
          // 더블체크 실패 시 1차 결과 유지
        }
      }
    }
  }

  onProgress({
    stage: 'completed',
    message: `검토 완료 — 총 ${finalAudits.length}문항 분석 완료${
      visualVerifiedPageSet.size > 0 ? ` (도표·그림 ${visualVerifiedPageSet.size}쪽 이미지 대조 포함)` : ''
    }`,
    percent: 100,
    rateLimitFallbackActive,
  });

  return {
    examTitle: resolvedTitle,
    subject: config.subject,
    subjectProfile: profileId,
    grade: config.grade,
    reviewerName: config.reviewerName,
    authorName: config.authorName,
    auditedAt: new Date().toISOString(),
    modelUsed: model,
    parsedItems,
    audits: finalAudits,
    metaVerification,
    blueprintReport,
    rubricAuditReport,
    visualVerifiedPages: Array.from(visualVerifiedPageSet).sort((a, b) => a - b),
    sourceFormat,
    isPartial: false,
    isDemoData: false,
  };
}

/**
 * CRITICAL 판정 문항에 대해 상위 추론 모델(gemini-4-hydrogen)로 2차 교차 더블체크를 수행해
 * 오탐(False Positive) 여부를 검증합니다.
 */
export async function doubleCheckCriticalItem(params: {
  item: ParsedExamItem;
  firstPassAudit: ExamItemAudit;
  config: ExamSetupConfig;
  cachedPageImage?: string;
  signal?: AbortSignal;
}): Promise<DoubleCheckResult> {
  const { item, firstPassAudit, config, cachedPageImage, signal } = params;
  const pageImages: Record<number, string> = cachedPageImage
    ? { [item.pageNumber]: cachedPageImage }
    : {};

  const { input } = buildStage2MultimodalInput([item], config, pageImages, {
    forceAttachPageImages: Boolean(cachedPageImage),
    customInstruction: `1차 검토에서 본 문항이 CRITICAL(${firstPassAudit.issues
      .map((i) => i.category)
      .join(', ')})로 지적되었습니다. 1차 판정에 편향되지 말고 원문항을 처음부터 독립 재풀이·Python 검산해 실제 치명 오류가 맞는지(CONFIRMED) 아니면 1차 오탐 가능성(POSSIBLE_FALSE_POSITIVE)인지 엄격히 교차 검증하십시오.`,
  });

  const res = await callGeminiInteraction({
    apiKey: config.apiKey,
    model: DOUBLE_CHECK_MODEL,
    thinkingLevel: 'high',
    enableCodeExecution: true,
    jsonSchema: itemAuditResultJsonSchema,
    signal,
    systemInstruction:
      '당신은 대한민국 교육평가원 수준의 최종 교차 검증 심의위원입니다. 1차 AI가 지적한 CRITICAL 문항을 처음부터 독립 재풀이하여 진짜 결함인지 오탐인지 판정하십시오.',
    input,
  });

  const parsed = Stage2OutputZod.parse(parseJsonSafely(res.outputText));
  const second = parsed.audits[0];
  const secondAnswers = second?.aiDerivedAnswers ?? [];

  let verdict: DoubleCheckResult['verdict'] = 'NEEDS_TEACHER_REVIEW';
  const teacherCanon = firstPassAudit.teacherAnswer
    ? canonicalizeComparableAnswer(firstPassAudit.teacherAnswer)
    : '';

  if (secondAnswers.length >= 2 || secondAnswers.length === 0 || second?.severity === 'CRITICAL') {
    verdict = 'CONFIRMED';
  } else if (
    secondAnswers.length === 1 &&
    teacherCanon &&
    canonicalizeComparableAnswer(secondAnswers[0]) === teacherCanon &&
    (second?.severity === 'PASS' || second?.severity === 'INFO')
  ) {
    verdict = 'POSSIBLE_FALSE_POSITIVE';
  } else if (
    secondAnswers.length === 1 &&
    teacherCanon &&
    canonicalizeComparableAnswer(secondAnswers[0]) !== teacherCanon
  ) {
    verdict = 'CONFIRMED';
  }

  return {
    modelUsed: DOUBLE_CHECK_MODEL,
    verdict,
    aiDerivedAnswers: secondAnswers,
    summary:
      second?.independentSolution ||
      '2차 상위 모델 교차 검증이 완료되었습니다. 독립 풀이 결과를 확인해 주십시오.',
    checkedAt: new Date().toISOString(),
  };
}

/**
 * 단일 문항 정밀 재검산 (선택적 고해상도 수동 크롭 ROI 이미지 포함)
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
  } else if (file && !file.name.toLowerCase().endsWith('.hwpx')) {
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

async function prepareDocumentBlock(
  bytes: Uint8Array,
  base64: string,
  mimeType: string,
  apiKey: string,
  onRemoteFileUploaded?: (rf: UploadedRemoteFile) => void
): Promise<Record<string, unknown>> {
  if (bytes.byteLength > INLINE_PDF_MAX_BYTES) {
    const remoteFile = await uploadLargeDocumentToFilesApi(apiKey, bytes, mimeType);
    onRemoteFileUploaded?.(remoteFile);
    return {
      type: 'document',
      uri: remoteFile.uri,
      mime_type: remoteFile.mimeType,
    };
  }
  return {
    type: 'document',
    data: base64,
    mime_type: mimeType,
  };
}

async function callStage1Parser(params: {
  apiKey: string;
  model: string;
  subject: string;
  grade: string;
  pageInfo: string;
  mediaBlock: Record<string, unknown>;
  signal?: AbortSignal;
}) {
  const stage1Res = await callGeminiInteraction({
    apiKey: params.apiKey,
    model: params.model,
    thinkingLevel: 'minimal',
    jsonSchema: parsedExamItemsJsonSchema,
    signal: params.signal,
    systemInstruction:
      '당신은 대한민국 중·고등학교 지필평가 원안지 구조화 파서입니다. 수식은 정확히 LaTeX($...$)로 표기하고, 보기 번호는 "1"~"5" 숫자로 정규화하며, 그림·표·그래프가 포함된 문항은 반드시 hasVisualElement를 true로 설정하고 모든 수치와 축 라벨을 figureDescription에 기록하십시오.',
    input: [
      {
        type: 'text',
        text: `첨부된 시험 원안지(${params.pageInfo}, 교과: ${params.subject}, 대상: ${params.grade})에서 모든 문항을 번호순으로 추출해 JSON으로 반환해줘.
각 문항의 번호(itemNumber), 페이지 번호(pageNumber), 문항 유형(객관식/단답형/서술형), 배점(points), 발문(stem), 보기(choices: 1~5), 단서 조건(conditions), 그림·도표 설명(figureDescription), 도표·그림 포함 여부(hasVisualElement)를 누락 없이 정리해줘.`,
      },
      params.mediaBlock,
    ],
  });

  return Stage1OutputZod.parse(parseJsonSafely(stage1Res.outputText));
}

async function runRubricAuditStage(params: {
  apiKey: string;
  model: string;
  subject: string;
  grade: string;
  subjectiveItems: ParsedExamItem[];
  rubricText: string;
  signal?: AbortSignal;
}): Promise<RubricAuditReport> {
  const res = await callGeminiInteraction({
    apiKey: params.apiKey,
    model: params.model,
    thinkingLevel: 'medium',
    jsonSchema: rubricAuditJsonSchema,
    signal: params.signal,
    systemInstruction:
      '당신은 대한민국 중·고등학교 서술형·논술형 평가 채점기준표 감사관입니다. 채점자 간 점수 편차(이의제기)를 유발할 모호한 기준을 찾아내고, 각 서술형 문항마다 가상 학생 답안 3종(모범 답안 / 부분점수 경계 답안 / 예상 오답·표기 실수)을 모의 채점하여 채점 사각지대를 진단하십시오.',
    input: `교과: ${params.subject} (${params.grade})

[서술형·단답형 대상 문항]
${JSON.stringify(
  params.subjectiveItems.map((it) => ({
    itemNumber: it.itemNumber,
    points: it.points,
    stem: it.stem,
    conditions: it.conditions,
  }))
)}

[제출된 채점기준표(루브릭)]
${
  params.rubricText.trim() ||
  '(채점기준표 미입력 — 각 서술형 문항의 잠재적 채점 논란 포인트와 권장 부분점수 채점기준표, 가상 학생 답안 3종 시뮬레이션을 제안할 것)'
}`,
  });

  return RubricAuditOutputZod.parse(parseJsonSafely(res.outputText));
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
    signal?: AbortSignal;
  },
  onRateLimitRetry?: (attempt: number, waitMs: number) => void
): Promise<{ audits: ExamItemAudit[]; attachedPages: number[] }> {
  const profileId = config.subjectProfile || inferSubjectProfile(config.subject);
  const profile = SUBJECT_PROFILES[profileId];

  const { input, attachedPages, hasCroppedRoi } = buildStage2MultimodalInput(
    batch,
    { subject: config.subject, grade: config.grade, subjectProfile: profileId },
    pageImages,
    options
  );
  const attachedSet = new Set(attachedPages);

  const stage2Res = await callGeminiInteraction({
    apiKey: config.apiKey,
    model,
    thinkingLevel: 'high',
    enableCodeExecution: profile.enableCodeExecution,
    jsonSchema: itemAuditResultJsonSchema,
    signal: options?.signal,
    onRateLimitRetry,
    systemInstruction: `당신은 대한민국 중·고등학교 지필평가 교차 검토 수석 검토관(${profile.label} 전문)입니다. 출제자의 정답을 전혀 알지 못하는 블라인드 상태에서 각 문항을 독립적으로 완벽히 풀이하고, 복수정답·정답 없음·계산/사실 오류·도표 불일치·발문 모호성·오탈자를 엄격하게 판별하십시오.`,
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
