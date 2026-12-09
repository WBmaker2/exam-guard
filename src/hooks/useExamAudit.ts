import { useCallback, useEffect, useState } from 'react';
import {
  DEMO_ANSWER_KEY_TEXT,
  DEMO_BLUEPRINT_TEXT,
  createDemoAuditResult,
  generateDemoExamPdfFile,
} from '../data/sampleAuditDemo';
import { reconcileAuditWithTeacherAnswer } from '../services/gemini/answerMatcher';
import { reAuditSingleItem, runExamAuditPipeline } from '../services/gemini/examAuditPipeline';
import { DEFAULT_AUDIT_MODEL, deleteUploadedFile } from '../services/gemini/geminiClient';
import { normalizeItemNumber, verifyExamMetadata } from '../services/pdf/examMetaVerifier';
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
  ExamItemAudit,
  ExamSetupConfig,
  PipelineProgress,
  SavedLocalSessionMeta,
  UploadedRemoteFile,
} from '../types/examAudit';

const INITIAL_CONFIG: ExamSetupConfig = {
  examTitle: '',
  subject: '수학',
  grade: '고등학교 2학년',
  reviewerName: '',
  authorName: '',
  apiKey: '',
  apiTier: 'free',
  model: DEFAULT_AUDIT_MODEL,
  maskHeaderEnabled: true,
  maskTopPercent: 12,
  maskAllPages: false,
  answerKeyText: '',
  blueprintText: '',
};

const INITIAL_PROGRESS: PipelineProgress = {
  stage: 'idle',
  message: '원안지 PDF 또는 이미지를 업로드하고 검토를 시작하세요.',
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
  const [securityAccepted, setSecurityAccepted] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(true);
  const [config, setConfig] = useState<ExamSetupConfig>(INITIAL_CONFIG);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pageImages, setPageImages] = useState<Record<number, string>>({});
  const [currentPdfPage, setCurrentPdfPage] = useState<number>(1);
  const [highlightedItemNumber, setHighlightedItemNumber] = useState<string | null>(null);
  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [result, setResult] = useState<AuditSessionResult | null>(null);
  const [remoteFiles, setRemoteFiles] = useState<UploadedRemoteFile[]>([]);
  const [isDeletingRemoteFiles, setIsDeletingRemoteFiles] = useState(false);
  const [reAuditingItemNumber, setReAuditingItemNumber] = useState<string | null>(null);
  const [savedSessions, setSavedSessions] = useState<SavedLocalSessionMeta[]>([]);
  const [activeLocalSessionId, setActiveLocalSessionId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setSavedSessions(listLocalSessions());
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  const acceptSecurityGate = useCallback((tier: ApiTier) => {
    setConfig((prev) => ({ ...prev, apiTier: tier }));
    setSecurityAccepted(true);
    setSecurityModalOpen(false);
  }, []);

  const updateConfig = useCallback(<K extends keyof ExamSetupConfig>(key: K, value: ExamSetupConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  }, []);

  const selectExamFile = useCallback((file: File | null) => {
    setSelectedFile(file);
    setPageImages({});
    setCurrentPdfPage(1);
    setErrorMessage(null);
    if (file) {
      setConfig((prev) => ({
        ...prev,
        examTitle: prev.examTitle || file.name.replace(/\.[^.]+$/, ''),
      }));
    }
  }, []);

  const startAudit = useCallback(async () => {
    if (!securityAccepted) {
      setSecurityModalOpen(true);
      return;
    }
    if (!selectedFile) {
      setErrorMessage('검토할 원안지 PDF 또는 이미지 파일을 먼저 업로드해 주세요.');
      return;
    }
    if (!config.apiKey.trim()) {
      setErrorMessage('Google AI Studio API 키(BYOK)를 입력해 주세요.');
      return;
    }

    setErrorMessage(null);
    setStatusNotice(null);
    setActiveLocalSessionId(undefined);

    try {
      const auditResult = await runExamAuditPipeline({
        file: selectedFile,
        config,
        onProgress: setProgress,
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
      const msg = err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.';
      setErrorMessage(msg);
      setProgress({
        stage: 'error',
        message: '검토 파이프라인 실행 중 오류가 발생했습니다.',
        percent: 0,
      });
    }
  }, [securityAccepted, selectedFile, config]);

  const loadDemoSession = useCallback(async () => {
    setErrorMessage(null);
    setStatusNotice(null);
    setActiveLocalSessionId(undefined);
    const demoPdf = await generateDemoExamPdfFile();
    const demoResult = createDemoAuditResult();
    setSelectedFile(demoPdf);
    setPageImages({});
    setConfig((prev) => ({
      ...prev,
      examTitle: demoResult.examTitle,
      subject: demoResult.subject,
      grade: demoResult.grade,
      reviewerName: demoResult.reviewerName,
      authorName: demoResult.authorName,
      answerKeyText: DEMO_ANSWER_KEY_TEXT,
      blueprintText: DEMO_BLUEPRINT_TEXT,
    }));
    setResult(demoResult);
    setCurrentPdfPage(2);
    setHighlightedItemNumber('4');
    setProgress({
      stage: 'completed',
      message: '샘플 모의 원안지 검토 결과(10문항 · 결함 4건 + 배점 98점)가 로드되었습니다.',
      percent: 100,
    });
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

  /**
   * API 호출 없이 출제자 정답 수정본과 기존 AI 독립 풀이 정답을 즉시 결정론적 재대조합니다.
   */
  const reconcileTeacherAnswerLocally = useCallback(
    (itemNumber: string, updatedTeacherAnswer: string) => {
      setResult((prev) => {
        if (!prev) return prev;
        const parsedItem = prev.parsedItems.find(
          (p) => normalizeItemNumber(p.itemNumber) === normalizeItemNumber(itemNumber)
        );
        const existingAudit = prev.audits.find((a) => a.itemNumber === itemNumber);
        if (!parsedItem || !existingAudit) return prev;

        // 기존 불일치 이슈만 제거하고 나머지 발문/오탈자/도표 이슈는 보존한 뒤 새 정답으로 재판정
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

        const nextMeta = verifyExamMetadata(prev.parsedItems, rebuildTeacherAnswerMap(nextAudits));
        return {
          ...prev,
          audits: nextAudits,
          metaVerification: nextMeta,
        };
      });
      flashNotice(`${itemNumber}번 문항의 출제자 정답을 즉시 재대조하여 배점·정답 통계를 갱신했습니다.`);
    },
    [flashNotice]
  );

  /**
   * 특정 1개 문항만 Gemini thinking_level="high" + code_execution + 해당 쪽 마스킹 이미지로 정밀 재검산합니다.
   */
  const reAuditItemWithAi = useCallback(
    async (itemNumber: string, updatedTeacherAnswer: string, customInstruction?: string) => {
      if (!result) return;
      if (!config.apiKey.trim()) {
        setErrorMessage(
          'AI 정밀 재검산을 실행하려면 상단 [원안지·정답표 설정]에서 Google AI Studio API 키를 입력해 주세요. (정답표 수정만 반영하려면 [정답표만 즉시 재대조]를 사용하세요.)'
        );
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
        const updatedAudit = await reAuditSingleItem({
          item: parsedItem,
          file: selectedFile,
          config,
          updatedTeacherAnswer,
          customInstruction,
          cachedPageImage: pageImages[parsedItem.pageNumber],
          existingAlignment: existingAudit.curriculumAlignment,
          existingTeacherNote: existingAudit.teacherNote,
        });

        setResult((prev) => {
          if (!prev) return prev;
          const nextAudits = prev.audits.map((a) =>
            a.itemNumber === itemNumber ? updatedAudit : a
          );
          const nextMeta = verifyExamMetadata(prev.parsedItems, rebuildTeacherAnswerMap(nextAudits));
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
            updatedAudit.visualImageAttached ? ' (해당 쪽 마스킹 이미지 대조 포함)' : ''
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
    [result, config, selectedFile, pageImages, flashNotice]
  );

  // 세션 저장 / 복원 (API 키 절대 미저장)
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

  const importSessionFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const restored = parseSessionFromJson(text);
        applyRestoredSession(restored, file.name);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '세션 파일을 불러오는 중 오류가 발생했습니다.');
      }
    },
    [applyRestoredSession]
  );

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
    setResult(null);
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
    selectExamFile,
    currentPdfPage,
    setCurrentPdfPage,
    highlightedItemNumber,
    progress,
    errorMessage,
    setErrorMessage,
    statusNotice,
    setStatusNotice,
    result,
    remoteFiles,
    isDeletingRemoteFiles,
    reAuditingItemNumber,
    savedSessions,
    startAudit,
    loadDemoSession,
    toggleItemResolved,
    updateItemTeacherNote,
    reconcileTeacherAnswerLocally,
    reAuditItemWithAi,
    saveCurrentSessionLocally,
    loadSavedLocalSession,
    deleteSavedLocalSession,
    clearSavedLocalSessions,
    exportSessionFile,
    importSessionFile,
    jumpToItemPage,
    cleanupAllRemoteFiles,
    resetSession,
  };
}
