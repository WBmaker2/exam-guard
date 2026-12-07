import { useCallback, useState } from 'react';
import {
  DEMO_ANSWER_KEY_TEXT,
  DEMO_BLUEPRINT_TEXT,
  createDemoAuditResult,
  generateDemoExamPdfFile,
} from '../data/sampleAuditDemo';
import { runExamAuditPipeline } from '../services/gemini/examAuditPipeline';
import { DEFAULT_AUDIT_MODEL, deleteUploadedFile } from '../services/gemini/geminiClient';
import type {
  ApiTier,
  AuditSessionResult,
  ExamSetupConfig,
  PipelineProgress,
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

export function useExamAudit() {
  const [securityAccepted, setSecurityAccepted] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(true);
  const [config, setConfig] = useState<ExamSetupConfig>(INITIAL_CONFIG);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [currentPdfPage, setCurrentPdfPage] = useState<number>(1);
  const [highlightedItemNumber, setHighlightedItemNumber] = useState<string | null>(null);
  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<AuditSessionResult | null>(null);
  const [remoteFiles, setRemoteFiles] = useState<UploadedRemoteFile[]>([]);
  const [isDeletingRemoteFiles, setIsDeletingRemoteFiles] = useState(false);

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
    try {
      const auditResult = await runExamAuditPipeline({
        file: selectedFile,
        config,
        onProgress: setProgress,
        onRemoteFileUploaded: (rf) => {
          setRemoteFiles((prev) => [...prev, rf]);
        },
      });
      setResult(auditResult);
      // 첫 번째 치명/주의 이슈 페이지로 포커스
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
    const demoPdf = await generateDemoExamPdfFile();
    const demoResult = createDemoAuditResult();
    setSelectedFile(demoPdf);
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
    }
  }, [remoteFiles, config.apiKey]);

  const resetSession = useCallback(() => {
    setResult(null);
    setHighlightedItemNumber(null);
    setErrorMessage(null);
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
    result,
    remoteFiles,
    isDeletingRemoteFiles,
    startAudit,
    loadDemoSession,
    toggleItemResolved,
    jumpToItemPage,
    cleanupAllRemoteFiles,
    resetSession,
  };
}
