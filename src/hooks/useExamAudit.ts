import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEMO_ANSWER_KEY_TEXT,
  DEMO_BLUEPRINT_TEXT,
  DEMO_RUBRIC_TEXT,
  createDemoAuditResult,
  createDemoBaselineAuditResult,
  generateDemoExamPdfFile,
} from '../data/sampleAuditDemo';
import { compareAuditSessions } from '../services/diff/sessionDiffAnalyzer';
import { reconcileAuditWithTeacherAnswer } from '../services/gemini/answerMatcher';
import {
  doubleCheckCriticalItem,
  reAuditSingleItem,
  runExamAuditPipeline,
} from '../services/gemini/examAuditPipeline';
import { DEFAULT_AUDIT_MODEL, deleteUploadedFile, isAbortError } from '../services/gemini/geminiClient';
import { extractBlueprintFromPdfOrImage } from '../services/import/answerKeyPdfExtractor';
import {
  parseBlueprintHwpx,
  parseStructuredBlueprintCsv,
} from '../services/import/blueprintHwpxParser';
import { parseExamDraftHwpx } from '../services/import/hwpxExamParser';
import { normalizeItemNumber, verifyExamMetadata } from '../services/pdf/examMetaVerifier';
import { cropPageRegionToBase64 } from '../services/pdf/pdfHeaderMasker';
import {
  decryptSessionFromEnvelope,
  downloadEncryptedSession,
  isEncryptedSessionText,
} from '../services/storage/encryptedSessionService';
import {
  clearAllLocalSessions,
  deleteLocalSessionById,
  downloadSessionJson,
  listLocalSessions,
  loadLocalSessionById,
  parseSessionFromJson,
  saveSessionToLocalBrowser,
} from '../services/storage/sessionStorageService';
import type {
  ApiTier,
  AuditSessionResult,
  CustomMaskRect,
  ExamItemAudit,
  ExamSetupConfig,
  NormalizedPdfRect,
  ParsedExamItem,
  PipelineProgress,
  RoiCropSelection,
  SavedLocalSessionMeta,
  UploadedRemoteFile,
} from '../types/examAudit';

const INITIAL_CONFIG: ExamSetupConfig = {
  examTitle: '',
  subject: '수학',
  subjectProfile: 'stem',
  grade: '고등학교 2학년',
  reviewerName: '',
  authorName: '',
  apiKey: '',
  apiTier: 'free',
  model: DEFAULT_AUDIT_MODEL,
  autoDoubleCheckCritical: false,
  maskHeaderEnabled: true,
  maskTopPercent: 12,
  maskAllPages: false,
  maskFooterEnabled: false,
  maskFooterPercent: 7,
  customMaskBoxes: [],
  answerKeyText: '',
  blueprintText: '',
  rubricText: '',
  blueprintExpectations: [],
};

const INITIAL_PROGRESS: PipelineProgress = {
  stage: 'idle',
  message: '원안지 PDF, 이미지 또는 한글(.hwpx) 파일을 업로드하고 검토를 시작하세요.',
  percent: 0,
};

function rebuildTeacherAnswerMap(audits: ExamItemAudit[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const a of audits) {
    if (a.teacherAnswer.trim()) {
      map[normalizeItemNumber(a.itemNumber)] = a.teacherAnswer.trim();
    }
  }
  return map;
}

export function useExamAudit() {
  const abortControllerRef = useRef<AbortController | null>(null);

  const [securityAccepted, setSecurityAccepted] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(true);
  const [config, setConfig] = useState<ExamSetupConfig>(INITIAL_CONFIG);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [hwpxPreviewItems, setHwpxPreviewItems] = useState<ParsedExamItem[]>([]);
  const [pageImages, setPageImages] = useState<Record<number, string>>({});
  const [currentPdfPage, setCurrentPdfPage] = useState<number>(1);
  const [highlightedItemNumber, setHighlightedItemNumber] = useState<string | null>(null);
  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [result, setResult] = useState<AuditSessionResult | null>(null);
  const [baselineSession, setBaselineSession] = useState<AuditSessionResult | null>(null);
  const [remoteFiles, setRemoteFiles] = useState<UploadedRemoteFile[]>([]);
  const [isDeletingRemoteFiles, setIsDeletingRemoteFiles] = useState(false);
  const [reAuditingItemNumber, setReAuditingItemNumber] = useState<string | null>(null);
  const [doubleCheckingItemNumber, setDoubleCheckingItemNumber] = useState<string | null>(null);
  const [isImportingBlueprint, setIsImportingBlueprint] = useState(false);
  const [activeRoiCrop, setActiveRoiCrop] = useState<RoiCropSelection | null>(null);
  const [savedSessions, setSavedSessions] = useState<SavedLocalSessionMeta[]>([]);
  const [activeLocalSessionId, setActiveLocalSessionId] = useState<string | undefined>(undefined);

  // 암호화 세션 모달 상태
  const [passphraseModalMode, setPassphraseModalMode] = useState<'encrypt' | 'decrypt' | null>(null);
  const [pendingEncryptedPayload, setPendingEncryptedPayload] = useState<{
    fileName: string;
    text: string;
  } | null>(null);
  const [passphraseError, setPassphraseError] = useState<string | null>(null);

  useEffect(() => {
    setSavedSessions(listLocalSessions());
  }, []);

  const diffReport = useMemo(() => {
    if (!baselineSession || !result) return null;
    return compareAuditSessions(baselineSession, result);
  }, [baselineSession, result]);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  const acceptSecurityGate = useCallback((tier: ApiTier, apiKey?: string) => {
    setConfig((prev) => ({
      ...prev,
      apiTier: tier,
      ...(apiKey !== undefined ? { apiKey } : {}),
    }));
    setSecurityAccepted(true);
    setSecurityModalOpen(false);
  }, []);

  const updateConfig = useCallback(<K extends keyof ExamSetupConfig>(key: K, value: ExamSetupConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  }, []);

  const selectExamFile = useCallback(
    async (file: File | null) => {
      setSelectedFile(file);
      setPageImages({});
      setHwpxPreviewItems([]);
      setActiveRoiCrop(null);
      setCurrentPdfPage(1);
      setErrorMessage(null);
      if (!file) return;

      setConfig((prev) => ({
        ...prev,
        examTitle: prev.examTitle || file.name.replace(/\.[^.]+$/, ''),
      }));

      // 한글(.hwpx) 원안지 직접 선택 시 즉시 로컬 파싱하여 미리보기 표시
      if (file.name.toLowerCase().endsWith('.hwpx')) {
        try {
          const parsed = await parseExamDraftHwpx(await file.arrayBuffer());
          setHwpxPreviewItems(parsed.items);
          if (parsed.detectedTitle) {
            setConfig((prev) => ({
              ...prev,
              examTitle: prev.examTitle || parsed.detectedTitle,
            }));
          }
          flashNotice(
            `한글(.hwpx) 원안지에서 ${parsed.items.length}문항(한글 수식 ${parsed.equationCount}개)을 OCR 없이 즉시 추출했습니다.`
          );
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? err.message : 'HWPX 원안지 파싱 중 오류가 발생했습니다.'
          );
        }
      }
    },
    [flashNotice]
  );

  // 자유 마스킹 박스 관리
  const addCustomMaskBox = useCallback(
    (rect: NormalizedPdfRect, page: number | 'all', label = '사용자 보안 마스킹') => {
      const box: CustomMaskRect = {
        id: `mask_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        page,
        label,
        ...rect,
      };
      setConfig((prev) => ({
        ...prev,
        customMaskBoxes: [...prev.customMaskBoxes, box],
      }));
      flashNotice(
        page === 'all'
          ? '모든 페이지에 적용되는 자유 보안 마스킹 영역을 추가했습니다.'
          : `${page}쪽에 적용되는 자유 보안 마스킹 영역을 추가했습니다.`
      );
    },
    [flashNotice]
  );

  const addAutoDetectedMasks = useCallback(
    (boxes: CustomMaskRect[]) => {
      if (boxes.length === 0) return;
      setConfig((prev) => ({
        ...prev,
        customMaskBoxes: [...prev.customMaskBoxes, ...boxes],
      }));
      flashNotice(`기관정보·출제자 키워드 ${boxes.length}곳을 보안 마스킹 박스로 자동 추가했습니다.`);
    },
    [flashNotice]
  );

  const removeCustomMaskBox = useCallback((id: string) => {
    setConfig((prev) => ({
      ...prev,
      customMaskBoxes: prev.customMaskBoxes.filter((b) => b.id !== id),
    }));
  }, []);

  const toggleCustomMaskScope = useCallback((id: string, currentPage: number) => {
    setConfig((prev) => ({
      ...prev,
      customMaskBoxes: prev.customMaskBoxes.map((b) =>
        b.id === id ? { ...b, page: b.page === 'all' ? currentPage : 'all' } : b
      ),
    }));
  }, []);

  // 도표 ROI 크롭 캡처
  const captureRoiCrop = useCallback(
    async (pageNumber: number, rect: NormalizedPdfRect) => {
      if (!selectedFile) {
        setErrorMessage('크롭할 원안지 PDF 또는 이미지가 로드되어 있지 않습니다.');
        return;
      }
      setErrorMessage(null);
      try {
        const { previewDataUrl, base64Jpeg } = await cropPageRegionToBase64(
          selectedFile,
          pageNumber,
          rect,
          {
            enabled: config.maskHeaderEnabled,
            topPercent: config.maskTopPercent,
            maskAllPages: config.maskAllPages,
            footerEnabled: config.maskFooterEnabled,
            footerBottomPercent: config.maskFooterPercent,
            customMaskBoxes: config.customMaskBoxes,
          }
        );
        setActiveRoiCrop({
          pageNumber,
          rect,
          previewDataUrl,
          base64Jpeg,
        });
        flashNotice(
          `${pageNumber}쪽 도표·그래프 영역(고해상도 ROI)이 캡처되었습니다. 문항 카드의 [정답 수정 · 재검산]에서 바로 첨부할 수 있습니다.`
        );
      } catch (err) {
        setErrorMessage(
          `도표 영역 크롭 실패: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [selectedFile, config, flashNotice]
  );

  const clearRoiCrop = useCallback(() => {
    setActiveRoiCrop(null);
  }, []);

  // 이원목적분류표·정답표 파일(.hwpx / .csv / .pdf / 이미지) 통합 자동 추출 & 배점 교차 검산
  const importBlueprintFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setIsImportingBlueprint(true);
      try {
        const lower = file.name.toLowerCase();
        let imported;
        if (lower.endsWith('.hwpx')) {
          const buf = await file.arrayBuffer();
          imported = await parseBlueprintHwpx(buf);
        } else if (
          lower.endsWith('.csv') ||
          lower.endsWith('.tsv') ||
          lower.endsWith('.txt') ||
          file.type.startsWith('text/')
        ) {
          const text = await file.text();
          imported = parseStructuredBlueprintCsv(text);
        } else if (lower.endsWith('.pdf') || file.type === 'application/pdf' || file.type.startsWith('image/')) {
          imported = await extractBlueprintFromPdfOrImage(file, config.apiKey, config.model);
        } else {
          throw new Error('지원하지 않는 파일 형식입니다. (.hwpx, .csv, .tsv, .pdf, 이미지 지원)');
        }

        setConfig((prev) => ({
          ...prev,
          answerKeyText: imported.generatedAnswerKeyText || prev.answerKeyText,
          blueprintText: imported.generatedBlueprintText || prev.blueprintText,
          blueprintExpectations: imported.expectations,
        }));

        setResult((prev) => {
          if (!prev) return prev;
          const nextMeta = verifyExamMetadata(
            prev.parsedItems,
            rebuildTeacherAnswerMap(prev.audits),
            imported.expectations
          );
          return {
            ...prev,
            metaVerification: nextMeta,
          };
        });

        flashNotice(
          `${imported.sourceKind.toUpperCase()} 파일에서 ${imported.expectations.length}문항(${imported.detectedColumns.join(
            '·'
          )})을 자동 추출하여 배점 교차 검산에 연동했습니다.`
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : '이원목적분류표·정답표 파싱 중 오류가 발생했습니다.'
        );
      } finally {
        setIsImportingBlueprint(false);
      }
    },
    [config.apiKey, config.model, flashNotice]
  );

  const clearBlueprintExpectations = useCallback(() => {
    setConfig((prev) => ({ ...prev, blueprintExpectations: [] }));
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        metaVerification: verifyExamMetadata(prev.parsedItems, rebuildTeacherAnswerMap(prev.audits)),
      };
    });
  }, []);

  const abortAudit = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      flashNotice('검토 중단을 요청했습니다. 이미 완료된 배치 결과는 대시보드에 보존됩니다.');
    }
  }, [flashNotice]);

  const startAudit = useCallback(async () => {
    if (!securityAccepted) {
      setSecurityModalOpen(true);
      return;
    }
    if (!selectedFile) {
      setErrorMessage('검토할 원안지 PDF, 이미지 또는 .hwpx 파일을 먼저 업로드해 주세요.');
      return;
    }
    if (!config.apiKey.trim()) {
      setErrorMessage('상단 [무료 티어 · API 키 설정] 팝업에서 Google AI Studio API 키를 입력해 주세요.');
      setSecurityModalOpen(true);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setStatusNotice(null);
    setActiveLocalSessionId(undefined);

    try {
      const auditResult = await runExamAuditPipeline({
        file: selectedFile,
        config,
        signal: controller.signal,
        onProgress: setProgress,
        onPartialResult: (partial) => {
          setResult(partial);
        },
        onRemoteFileUploaded: (rf) => {
          setRemoteFiles((prev) => [...prev, rf]);
        },
        onPageImagesReady: (imgs) => {
          setPageImages(imgs);
        },
      });
      setResult(auditResult);
      const firstCritical = auditResult.audits.find((a) => a.severity === 'CRITICAL');
      if (firstCritical) {
        setCurrentPdfPage(firstCritical.pageNumber);
        setHighlightedItemNumber(firstCritical.itemNumber);
      }
    } catch (err) {
      if (isAbortError(err)) {
        setProgress({
          stage: 'aborted',
          message: '사용자가 검토를 중단했습니다.',
          percent: 0,
        });
      } else {
        const msg = err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.';
        setErrorMessage(msg);
        setProgress({
          stage: 'error',
          message: '검토 파이프라인 실행 중 오류가 발생했습니다.',
          percent: 0,
        });
      }
    } finally {
      abortControllerRef.current = null;
    }
  }, [securityAccepted, selectedFile, config]);

  const loadDemoSession = useCallback(async () => {
    setErrorMessage(null);
    setStatusNotice(null);
    setActiveLocalSessionId(undefined);
    setBaselineSession(null);
    setActiveRoiCrop(null);
    setHwpxPreviewItems([]);
    const demoPdf = await generateDemoExamPdfFile();
    const demoResult = createDemoAuditResult();
    setSelectedFile(demoPdf);
    setPageImages({});
    setConfig((prev) => ({
      ...prev,
      examTitle: demoResult.examTitle,
      subject: demoResult.subject,
      subjectProfile: 'stem',
      grade: demoResult.grade,
      reviewerName: demoResult.reviewerName,
      authorName: demoResult.authorName,
      answerKeyText: DEMO_ANSWER_KEY_TEXT,
      blueprintText: DEMO_BLUEPRINT_TEXT,
      rubricText: DEMO_RUBRIC_TEXT,
    }));
    setResult(demoResult);
    setCurrentPdfPage(2);
    setHighlightedItemNumber('4');
    setProgress({
      stage: 'completed',
      message: '샘플 모의 원안지 검토 결과(10문항 · 결함 4건 · 단서 누설 · 채점기준표 시뮬레이션)가 로드되었습니다.',
      percent: 100,
    });
  }, []);

  // 1차 ↔ 2차 버전 비교(Diff) 기준선 관리
  const loadBaselineSessionFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseSessionFromJson(text);
        setBaselineSession(parsed);
        flashNotice(`1차 기준선("${parsed.examTitle}")과 현재 검토 결과를 비교 분석했습니다.`);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '1차 기준선 파일을 불러오지 못했습니다.');
      }
    },
    [flashNotice]
  );

  const selectLocalBaselineSession = useCallback(
    (id: string) => {
      const loaded = loadLocalSessionById(id);
      if (!loaded) {
        setErrorMessage('선택한 로컬 세션을 기준선으로 불러오지 못했습니다.');
        return;
      }
      setBaselineSession(loaded);
      flashNotice(`로컬 기록("${loaded.examTitle}")을 1차 기준선으로 비교 분석했습니다.`);
    },
    [flashNotice]
  );

  const loadDemoBaseline = useCallback(() => {
    const demoBaseline = createDemoBaselineAuditResult();
    setBaselineSession(demoBaseline);
    flashNotice('데모 1차 원안지 기준선을 불러와 현재 2차 검토 결과와 비교했습니다.');
  }, [flashNotice]);

  const clearBaselineSession = useCallback(() => {
    setBaselineSession(null);
  }, []);

  const toggleItemResolved = useCallback((itemNumber: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        audits: prev.audits.map((a) =>
          a.itemNumber === itemNumber ? { ...a, resolved: !a.resolved } : a
        ),
      };
    });
  }, []);

  const updateItemTeacherNote = useCallback((itemNumber: string, teacherNote: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        audits: prev.audits.map((a) =>
          a.itemNumber === itemNumber ? { ...a, teacherNote } : a
        ),
      };
    });
  }, []);

  const reconcileTeacherAnswerLocally = useCallback(
    (itemNumber: string, updatedTeacherAnswer: string) => {
      setResult((prev) => {
        if (!prev) return prev;
        const parsedItem = prev.parsedItems.find(
          (p) => normalizeItemNumber(p.itemNumber) === normalizeItemNumber(itemNumber)
        );
        const existingAudit = prev.audits.find((a) => a.itemNumber === itemNumber);
        if (!parsedItem || !existingAudit) return prev;

        const nonMismatchIssues = existingAudit.issues.filter(
          (iss) => iss.category !== '정답 없음/불일치'
        );
        const baseSeverity =
          nonMismatchIssues.some((i) => i.severity === 'CRITICAL')
            ? 'CRITICAL'
            : nonMismatchIssues.some((i) => i.severity === 'WARNING')
              ? 'WARNING'
              : nonMismatchIssues.some((i) => i.severity === 'INFO')
                ? 'INFO'
                : 'PASS';

        const reconciled = reconcileAuditWithTeacherAnswer(
          parsedItem,
          {
            itemNumber: existingAudit.itemNumber,
            aiDerivedAnswers: existingAudit.aiDerivedAnswers,
            severity: baseSeverity,
            independentSolution: existingAudit.independentSolution,
            codeVerificationSummary: null,
            issues: nonMismatchIssues,
          },
          updatedTeacherAnswer,
          existingAudit.codeVerificationLog
        );

        const nextAudits = prev.audits.map((a) =>
          a.itemNumber === itemNumber
            ? {
                ...reconciled,
                curriculumAlignment: existingAudit.curriculumAlignment,
                teacherNote: existingAudit.teacherNote,
                visualImageAttached: existingAudit.visualImageAttached,
                reAuditedAt: new Date().toISOString(),
                resolved: false,
              }
            : a
        );

        const nextMeta = verifyExamMetadata(
          prev.parsedItems,
          rebuildTeacherAnswerMap(nextAudits),
          config.blueprintExpectations
        );
        return {
          ...prev,
          audits: nextAudits,
          metaVerification: nextMeta,
        };
      });
      flashNotice(`${itemNumber}번 문항의 출제자 정답을 즉시 재대조하여 배점·정답 통계를 갱신했습니다.`);
    },
    [config.blueprintExpectations, flashNotice]
  );

  const reAuditItemWithAi = useCallback(
    async (
      itemNumber: string,
      updatedTeacherAnswer: string,
      customInstruction?: string,
      useRoiCrop = true
    ) => {
      if (!result) return;
      if (!config.apiKey.trim()) {
        setErrorMessage(
          'AI 정밀 재검산을 실행하려면 상단 [무료 티어 · API 키 설정] 팝업에서 Google AI Studio API 키를 입력해 주세요. (정답표 수정만 반영하려면 [정답표만 즉시 재대조]를 사용하세요.)'
        );
        setSecurityModalOpen(true);
        return;
      }

      const parsedItem = result.parsedItems.find(
        (p) => normalizeItemNumber(p.itemNumber) === normalizeItemNumber(itemNumber)
      );
      const existingAudit = result.audits.find((a) => a.itemNumber === itemNumber);
      if (!parsedItem || !existingAudit) return;

      setErrorMessage(null);
      setReAuditingItemNumber(itemNumber);

      try {
        const roiBase64 = useRoiCrop && activeRoiCrop ? activeRoiCrop.base64Jpeg : undefined;
        const updatedAudit = await reAuditSingleItem({
          item: parsedItem,
          file: selectedFile,
          config,
          updatedTeacherAnswer,
          customInstruction,
          cachedPageImage: pageImages[parsedItem.pageNumber],
          croppedRoiBase64: roiBase64,
          existingAlignment: existingAudit.curriculumAlignment,
          existingTeacherNote: existingAudit.teacherNote,
        });

        setResult((prev) => {
          if (!prev) return prev;
          const nextAudits = prev.audits.map((a) =>
            a.itemNumber === itemNumber ? updatedAudit : a
          );
          const nextMeta = verifyExamMetadata(
            prev.parsedItems,
            rebuildTeacherAnswerMap(nextAudits),
            config.blueprintExpectations
          );
          const nextVisualPages = updatedAudit.visualImageAttached
            ? Array.from(new Set([...(prev.visualVerifiedPages ?? []), parsedItem.pageNumber])).sort(
                (a, b) => a - b
              )
            : prev.visualVerifiedPages;
          return {
            ...prev,
            audits: nextAudits,
            metaVerification: nextMeta,
            visualVerifiedPages: nextVisualPages,
          };
        });
        flashNotice(
          `${itemNumber}번 문항 AI 정밀 재검산이 완료되었습니다.${
            roiBase64
              ? ' (고해상도 수동 크롭 도표 이미지 첨부)'
              : updatedAudit.visualImageAttached
                ? ' (해당 쪽 마스킹 이미지 대조 포함)'
                : ''
          }`
        );
      } catch (err) {
        setErrorMessage(
          `${itemNumber}번 문항 재검산 실패: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setReAuditingItemNumber(null);
      }
    },
    [result, config, selectedFile, pageImages, activeRoiCrop, flashNotice]
  );

  const runDoubleCheckOnCritical = useCallback(
    async (itemNumber: string) => {
      if (!result) return;
      if (!config.apiKey.trim()) {
        setErrorMessage('2차 교차 더블체크를 실행하려면 상단 [무료 티어 · API 키 설정] 팝업에서 Google AI Studio API 키를 입력해 주세요.');
        setSecurityModalOpen(true);
        return;
      }
      const parsedItem = result.parsedItems.find(
        (p) => normalizeItemNumber(p.itemNumber) === normalizeItemNumber(itemNumber)
      );
      const existingAudit = result.audits.find((a) => a.itemNumber === itemNumber);
      if (!parsedItem || !existingAudit) return;

      setErrorMessage(null);
      setDoubleCheckingItemNumber(itemNumber);
      try {
        const dc = await doubleCheckCriticalItem({
          item: parsedItem,
          firstPassAudit: existingAudit,
          config,
          cachedPageImage: pageImages[parsedItem.pageNumber],
        });
        setResult((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            audits: prev.audits.map((a) =>
              a.itemNumber === itemNumber ? { ...a, doubleCheck: dc } : a
            ),
          };
        });
        flashNotice(
          `${itemNumber}번 문항 2차 상위 모델 더블체크 완료: ${
            dc.verdict === 'CONFIRMED'
              ? '실제 치명 결함 확정'
              : dc.verdict === 'POSSIBLE_FALSE_POSITIVE'
                ? '1차 오탐 가능성 있음'
                : '교사 최종 확인 권장'
          }`
        );
      } catch (err) {
        setErrorMessage(
          `${itemNumber}번 더블체크 실패: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setDoubleCheckingItemNumber(null);
      }
    },
    [result, config, pageImages, flashNotice]
  );

  // 세션 저장 / 복원 / AES-256-GCM 암호화 공유
  const saveCurrentSessionLocally = useCallback(() => {
    if (!result) return;
    const savedMeta = saveSessionToLocalBrowser(result, activeLocalSessionId);
    setActiveLocalSessionId(savedMeta.id);
    setSavedSessions(listLocalSessions());
    flashNotice(`브라우저 로컬 저장소에 검토 세션("${savedMeta.examTitle}")을 저장했습니다. (API 키 미포함)`);
  }, [result, activeLocalSessionId, flashNotice]);

  const applyRestoredSession = useCallback(
    (restored: AuditSessionResult, sourceLabel: string, localId?: string) => {
      setErrorMessage(null);
      setResult(restored);
      setActiveLocalSessionId(localId);
      setConfig((prev) => ({
        ...prev,
        examTitle: restored.examTitle,
        subject: restored.subject,
        subjectProfile: restored.subjectProfile ?? prev.subjectProfile,
        grade: restored.grade,
        authorName: restored.authorName,
        reviewerName: restored.reviewerName,
        answerKeyText: restored.audits
          .filter((a) => a.teacherAnswer)
          .map((a) => `${a.itemNumber}, ${a.teacherAnswer}`)
          .join('\n'),
      }));
      const firstCritical = restored.audits.find((a) => a.severity === 'CRITICAL');
      setCurrentPdfPage(firstCritical?.pageNumber ?? 1);
      setHighlightedItemNumber(firstCritical?.itemNumber ?? null);
      setProgress({
        stage: 'completed',
        message: `${sourceLabel}에서 검토 세션("${restored.examTitle}")을 복원했습니다.`,
        percent: 100,
      });
      flashNotice(`${sourceLabel}에서 "${restored.examTitle}" 검토 세션을 복원했습니다.`);
    },
    [flashNotice]
  );

  const loadSavedLocalSession = useCallback(
    (id: string) => {
      const restored = loadLocalSessionById(id);
      if (!restored) {
        setErrorMessage('저장된 검토 세션을 불러오지 못했습니다. 데이터가 손상되었을 수 있습니다.');
        return;
      }
      applyRestoredSession(restored, '브라우저 로컬 기록', id);
    },
    [applyRestoredSession]
  );

  const deleteSavedLocalSession = useCallback(
    (id: string) => {
      deleteLocalSessionById(id);
      if (activeLocalSessionId === id) {
        setActiveLocalSessionId(undefined);
      }
      setSavedSessions(listLocalSessions());
      flashNotice('선택한 로컬 검토 기록을 삭제했습니다.');
    },
    [activeLocalSessionId, flashNotice]
  );

  const clearSavedLocalSessions = useCallback(() => {
    clearAllLocalSessions();
    setActiveLocalSessionId(undefined);
    setSavedSessions([]);
    flashNotice('브라우저에 임시 저장된 모든 검토 기록을 완전히 삭제했습니다.');
  }, [flashNotice]);

  const exportSessionFile = useCallback(() => {
    if (!result) return;
    downloadSessionJson(result);
    flashNotice('검토 세션 파일(.examguard.json)을 다운로드했습니다. (API 키 제외)');
  }, [result, flashNotice]);

  const openEncryptedExportModal = useCallback(() => {
    if (!result) return;
    setPassphraseError(null);
    setPassphraseModalMode('encrypt');
  }, [result]);

  const importSessionFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        if (file.name.toLowerCase().endsWith('.enc') || isEncryptedSessionText(text)) {
          setPendingEncryptedPayload({ fileName: file.name, text });
          setPassphraseError(null);
          setPassphraseModalMode('decrypt');
          return;
        }
        const restored = parseSessionFromJson(text);
        applyRestoredSession(restored, file.name);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '세션 파일을 불러오는 중 오류가 발생했습니다.');
      }
    },
    [applyRestoredSession]
  );

  const submitPassphrase = useCallback(
    async (passphrase: string) => {
      setPassphraseError(null);
      if (passphraseModalMode === 'encrypt' && result) {
        try {
          await downloadEncryptedSession(result, passphrase);
          setPassphraseModalMode(null);
          flashNotice('AES-256-GCM 암호화 세션(.examguard.enc)을 다운로드했습니다.');
        } catch (err) {
          setPassphraseError(err instanceof Error ? err.message : '암호화에 실패했습니다.');
        }
      } else if (passphraseModalMode === 'decrypt' && pendingEncryptedPayload) {
        try {
          const restored = await decryptSessionFromEnvelope(
            pendingEncryptedPayload.text,
            passphrase
          );
          setPassphraseModalMode(null);
          setPendingEncryptedPayload(null);
          applyRestoredSession(restored, `${pendingEncryptedPayload.fileName} (복호화됨)`);
        } catch (err) {
          setPassphraseError(err instanceof Error ? err.message : '복호화에 실패했습니다.');
        }
      }
    },
    [passphraseModalMode, result, pendingEncryptedPayload, applyRestoredSession, flashNotice]
  );

  const cancelPassphraseModal = useCallback(() => {
    setPassphraseModalMode(null);
    setPendingEncryptedPayload(null);
    setPassphraseError(null);
  }, []);

  const jumpToItemPage = useCallback((pageNumber: number, itemNumber: string) => {
    setCurrentPdfPage(Math.max(1, pageNumber));
    setHighlightedItemNumber(itemNumber);
  }, []);

  const cleanupAllRemoteFiles = useCallback(async () => {
    if (remoteFiles.length === 0) return;
    if (!config.apiKey.trim()) {
      setErrorMessage('원격 파일 삭제를 위해 API 키가 필요합니다.');
      return;
    }
    setIsDeletingRemoteFiles(true);
    const remaining: UploadedRemoteFile[] = [];
    const errors: string[] = [];

    for (const rf of remoteFiles) {
      try {
        await deleteUploadedFile(config.apiKey, rf.name);
      } catch (err) {
        remaining.push(rf);
        errors.push(`${rf.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    setRemoteFiles(remaining);
    setIsDeletingRemoteFiles(false);
    if (errors.length > 0) {
      setErrorMessage(`일부 원격 파일 삭제 실패: ${errors.join(' / ')}`);
    } else {
      flashNotice('Gemini Files API에 임시 업로드된 모든 원안지 파일을 서버에서 삭제했습니다.');
    }
  }, [remoteFiles, config.apiKey, flashNotice]);

  const resetSession = useCallback(() => {
    abortControllerRef.current?.abort();
    setResult(null);
    setBaselineSession(null);
    setActiveRoiCrop(null);
    setActiveLocalSessionId(undefined);
    setHighlightedItemNumber(null);
    setErrorMessage(null);
    setStatusNotice(null);
    setProgress(INITIAL_PROGRESS);
  }, []);

  return {
    securityAccepted,
    securityModalOpen,
    setSecurityModalOpen,
    acceptSecurityGate,
    config,
    updateConfig,
    selectedFile,
    hwpxPreviewItems,
    selectExamFile,
    currentPdfPage,
    setCurrentPdfPage,
    highlightedItemNumber,
    setHighlightedItemNumber,
    progress,
    errorMessage,
    setErrorMessage,
    statusNotice,
    setStatusNotice,
    result,
    diffReport,
    remoteFiles,
    isDeletingRemoteFiles,
    reAuditingItemNumber,
    doubleCheckingItemNumber,
    isImportingBlueprint,
    activeRoiCrop,
    savedSessions,
    passphraseModalMode,
    pendingEncryptedFileName: pendingEncryptedPayload?.fileName,
    passphraseError,
    startAudit,
    abortAudit,
    loadDemoSession,
    addCustomMaskBox,
    addAutoDetectedMasks,
    removeCustomMaskBox,
    toggleCustomMaskScope,
    captureRoiCrop,
    clearRoiCrop,
    importBlueprintFile,
    clearBlueprintExpectations,
    loadBaselineSessionFile,
    selectLocalBaselineSession,
    loadDemoBaseline,
    clearBaselineSession,
    toggleItemResolved,
    updateItemTeacherNote,
    reconcileTeacherAnswerLocally,
    reAuditItemWithAi,
    runDoubleCheckOnCritical,
    saveCurrentSessionLocally,
    loadSavedLocalSession,
    deleteSavedLocalSession,
    clearSavedLocalSessions,
    exportSessionFile,
    openEncryptedExportModal,
    importSessionFile,
    submitPassphrase,
    cancelPassphraseModal,
    jumpToItemPage,
    cleanupAllRemoteFiles,
    resetSession,
  };
}
