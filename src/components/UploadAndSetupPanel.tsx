import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileUp,
  KeyRound,
  Loader2,
  Lock,
  Play,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { GOOGLE_AI_STUDIO_API_KEY_URL } from './SecurityNoticeModal';
import { estimateAuditWorkload } from '../services/gemini/auditEstimator';
import { DEFAULT_AUDIT_MODEL } from '../services/gemini/geminiClient';
import { SUBJECT_PROFILES, inferSubjectProfile } from '../services/gemini/subjectProfiles';
import type { ExamSetupConfig, PipelineProgress, SubjectProfileId } from '../types/examAudit';

interface UploadAndSetupPanelProps {
  securityAccepted: boolean;
  onOpenSecurityModal: () => void;
  config: ExamSetupConfig;
  onUpdateConfig: <K extends keyof ExamSetupConfig>(key: K, value: ExamSetupConfig[K]) => void;
  selectedFile: File | null;
  hwpxItemCount?: number;
  onSelectFile: (file: File | null) => void;
  onStartAudit: () => void;
  onAbortAudit: () => void;
  onLoadDemo: () => void;
  isImportingBlueprint: boolean;
  onImportBlueprintFile: (file: File) => void;
  onClearBlueprintExpectations: () => void;
  progress: PipelineProgress;
  compact?: boolean;
}

const SUBJECT_PRESETS = [
  '수학',
  '수학Ⅰ',
  '수학Ⅱ',
  '확률과 통계',
  '미적분',
  '통합과학',
  '물리학Ⅰ',
  '화학Ⅰ',
  '생명과학Ⅰ',
  '국어',
  '영어',
  '한국사',
  '통합사회',
  '정보',
];

export function UploadAndSetupPanel({
  securityAccepted,
  onOpenSecurityModal,
  config,
  onUpdateConfig,
  selectedFile,
  hwpxItemCount = 0,
  onSelectFile,
  onStartAudit,
  onAbortAudit,
  onLoadDemo,
  isImportingBlueprint,
  onImportBlueprintFile,
  onClearBlueprintExpectations,
  progress,
  compact = false,
}: UploadAndSetupPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const blueprintFileInputRef = useRef<HTMLInputElement>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const isRunning =
    progress.stage === 'masking' ||
    progress.stage === 'uploading' ||
    progress.stage === 'stage1_parsing' ||
    progress.stage === 'stage2_auditing' ||
    progress.stage === 'stage3_blueprint' ||
    progress.stage === 'stage4_rubric' ||
    progress.stage === 'double_checking';

  const costEstimate = useMemo(() => {
    if (!selectedFile) return null;
    return estimateAuditWorkload({
      fileSizeBytes: selectedFile.size,
      itemCountHint: hwpxItemCount || config.blueprintExpectations.length || undefined,
      model: config.model,
      apiTier: config.apiTier,
      hasRubricText: Boolean(config.rubricText.trim()),
      autoDoubleCheckCritical: config.autoDoubleCheckCritical,
      isHwpxSource: selectedFile.name.toLowerCase().endsWith('.hwpx'),
    });
  }, [
    selectedFile,
    hwpxItemCount,
    config.blueprintExpectations.length,
    config.model,
    config.apiTier,
    config.rubricText,
    config.autoDoubleCheckCritical,
  ]);

  const handleFileChange = (files: FileList | null) => {
    if (!securityAccepted) {
      onOpenSecurityModal();
      return;
    }
    const first = files?.[0];
    if (first) {
      onSelectFile(first);
    }
  };

  const handleCsvUpload = async (files: FileList | null) => {
    const first = files?.[0];
    if (!first) return;
    const text = await first.text();
    onUpdateConfig('answerKeyText', text);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    if (!securityAccepted) {
      onOpenSecurityModal();
      return;
    }
    handleFileChange(event.dataTransfer.files);
  };

  return (
    <section
      aria-label="출제 원안지 업로드 및 검토 설정"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base font-bold tracking-tight text-slate-900">
            출제 원안지 입력 및 검토 설정
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Stage 1 구조화 파싱 → Stage 2 블라인드 독립 풀이·Python 검산 → Stage 3 성취기준 정합성 분석
          </p>
        </div>

        <button
          type="button"
          onClick={onLoadDemo}
          disabled={isRunning}
          data-testid="load-demo-btn"
          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>샘플 모의 원안지로 체험하기</span>
        </button>
      </div>

      {/* 원안지 PDF / 이미지 / HWPX 드롭존 */}
      <div className="mt-4">
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          1. 출제 원안지 파일 (PDF, 문항 이미지, 또는 한글 .hwpx 직접 입력)
        </label>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (securityAccepted) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`relative rounded-xl border-2 border-dashed p-4 transition-colors ${
            !securityAccepted
              ? 'border-slate-200 bg-slate-50/90'
              : isDragging
                ? 'border-blue-500 bg-blue-50/60'
                : selectedFile
                  ? 'border-emerald-300 bg-emerald-50/30'
                  : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp,.hwpx"
            disabled={!securityAccepted || isRunning}
            onChange={(e) => handleFileChange(e.target.files)}
            className="sr-only"
            data-testid="exam-file-input"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                  selectedFile ? 'bg-emerald-100 text-emerald-700' : 'bg-white border border-slate-200 text-slate-500'
                }`}
              >
                {securityAccepted ? (
                  <FileUp className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Lock className="h-5 w-5 text-amber-600" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                {selectedFile ? (
                  <>
                    <p className="truncate text-sm font-semibold text-slate-900">{selectedFile.name}</p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB ·{' '}
                      {selectedFile.size > 20 * 1024 * 1024
                        ? '20MB 초과 (Files API 업로드 후 즉시 삭제 지원)'
                        : '20MB 이하 (인라인 직접 전송)'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium text-slate-800">
                      {securityAccepted
                        ? 'PDF 원안지 또는 문항 이미지를 드래그하거나 선택하세요'
                        : '보안 수칙 동의 후 원안지 파일 업로드가 활성화됩니다'}
                    </p>
                    <p className="text-xs text-slate-500">
                      권장: PDF (20MB 이하 인라인, 초과 시 Files API 자동 전환)
                    </p>
                  </>
                )}
              </div>
            </div>

            {securityAccepted ? (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => fileInputRef.current?.click()}
                className="shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {selectedFile ? '파일 변경' : '파일 선택'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenSecurityModal}
                className="shrink-0 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                보안 수칙 먼저 확인
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 로컬 헤더 마스킹 설정 */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={config.maskHeaderEnabled}
              onChange={(e) => onUpdateConfig('maskHeaderEnabled', e.target.checked)}
              className="h-4 w-4 rounded accent-[#1E3A5F]"
            />
            <Shield className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
            <span>전송 전 상단 학교명·출제교사 헤더 로컬 Canvas 마스킹 (권장)</span>
          </label>

          {config.maskHeaderEnabled && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={config.maskAllPages}
                onChange={(e) => onUpdateConfig('maskAllPages', e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#1E3A5F]"
              />
              <span>모든 페이지 상단 적용</span>
            </label>
          )}
        </div>

        {config.maskHeaderEnabled && (
          <div className="mt-2.5 flex items-center gap-3">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <label htmlFor="mask-top-slider" className="text-xs text-slate-600 shrink-0">
              상단 가림 영역
            </label>
            <input
              id="mask-top-slider"
              type="range"
              min={5}
              max={28}
              step={1}
              value={config.maskTopPercent}
              onChange={(e) => onUpdateConfig('maskTopPercent', Number(e.target.value))}
              className="h-1.5 flex-1 accent-[#1E3A5F]"
            />
            <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-800">
              {config.maskTopPercent}%
            </span>
          </div>
        )}

        {/* 하단 꼬리말 마스킹 + 자유 박스 안내 */}
        <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={config.maskFooterEnabled}
                onChange={(e) => onUpdateConfig('maskFooterEnabled', e.target.checked)}
                data-testid="mask-footer-toggle"
                className="h-3.5 w-3.5 rounded accent-[#1E3A5F]"
              />
              <span>하단 꼬리말(학교명·쪽번호 영역) 일괄 마스킹 추가</span>
            </label>

            {config.customMaskBoxes.length > 0 && (
              <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800 tabular-nums">
                자유 마스킹 박스 {config.customMaskBoxes.length}개 적용 중
              </span>
            )}
          </div>

          {config.maskFooterEnabled && (
            <div className="flex items-center gap-3">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <label htmlFor="mask-footer-slider" className="text-xs text-slate-600 shrink-0">
                하단 가림 영역
              </label>
              <input
                id="mask-footer-slider"
                type="range"
                min={4}
                max={18}
                step={1}
                value={config.maskFooterPercent}
                onChange={(e) => onUpdateConfig('maskFooterPercent', Number(e.target.value))}
                className="h-1.5 flex-1 accent-[#1E3A5F]"
              />
              <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-800">
                {config.maskFooterPercent}%
              </span>
            </div>
          )}
        </div>
      </div>

      {/* API 키 & 기본 정보 */}
      <div className={`mt-4 grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        <div className="sm:col-span-2">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="gemini-api-key" className="text-xs font-semibold text-slate-700">
              2. Google AI Studio API 키 (무료 티어 전용 · BYOK)
            </label>
            <a
              href={GOOGLE_AI_STUDIO_API_KEY_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="setup-aistudio-apikey-link"
              className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800 transition-colors hover:bg-blue-100"
            >
              <span>무료 API 키 발급받기 (Google AI Studio)</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="gemini-api-key"
                type={showApiKey ? 'text' : 'password'}
                value={config.apiKey}
                onChange={(e) => onUpdateConfig('apiKey', e.target.value)}
                placeholder="AIzaSy... (브라우저 메모리에만 보관, 서버 저장 없음)"
                autoComplete="off"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={showApiKey ? 'API 키 숨기기' : 'API 키 보기'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <select
              aria-label="Gemini 모델 선택"
              value={config.model}
              onChange={(e) => onUpdateConfig('model', e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 focus:border-blue-600"
            >
              <option value={DEFAULT_AUDIT_MODEL}>gemini-3.5-flash-lite (권장)</option>
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (고성능)</option>
            </select>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            위 <strong>무료 API 키 발급받기</strong> 링크에서 구글 계정으로 무료 키를 바로 생성·복사해 붙여넣으세요.
            키는 브라우저 메모리에만 유지됩니다.
          </p>
        </div>

        <div>
          <label htmlFor="exam-title" className="block text-xs font-semibold text-slate-700 mb-1">
            시험명
          </label>
          <input
            id="exam-title"
            type="text"
            value={config.examTitle}
            onChange={(e) => onUpdateConfig('examTitle', e.target.value)}
            placeholder="예: 1학기 중간고사 수학Ⅰ"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="exam-subject" className="block text-xs font-semibold text-slate-700 mb-1">
              교과
            </label>
            <input
              id="exam-subject"
              list="subject-presets"
              value={config.subject}
              onChange={(e) => {
                const nextSubj = e.target.value;
                onUpdateConfig('subject', nextSubj);
                onUpdateConfig('subjectProfile', inferSubjectProfile(nextSubj));
              }}
              placeholder="수학Ⅰ"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
            <datalist id="subject-presets">
              {SUBJECT_PRESETS.map((subj) => (
                <option key={subj} value={subj} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="exam-grade" className="block text-xs font-semibold text-slate-700 mb-1">
              학년
            </label>
            <input
              id="exam-grade"
              type="text"
              value={config.grade}
              onChange={(e) => onUpdateConfig('grade', e.target.value)}
              placeholder="고등학교 2학년"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        <div>
          <label htmlFor="author-name" className="block text-xs font-semibold text-slate-700 mb-1">
            출제 교사 (검토 의견서 서명란용, 선택)
          </label>
          <input
            id="author-name"
            type="text"
            value={config.authorName}
            onChange={(e) => onUpdateConfig('authorName', e.target.value)}
            placeholder="비워두면 공란 출력"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div>
          <label htmlFor="reviewer-name" className="block text-xs font-semibold text-slate-700 mb-1">
            교차 검토 교사 (서명란용, 선택)
          </label>
          <input
            id="reviewer-name"
            type="text"
            value={config.reviewerName}
            onChange={(e) => onUpdateConfig('reviewerName', e.target.value)}
            placeholder="비워두면 공란 출력"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <div>
            <label htmlFor="subject-profile" className="block text-xs font-semibold text-slate-700 mb-1">
              교과별 특화 검토 프로필
            </label>
            <select
              id="subject-profile"
              value={config.subjectProfile}
              onChange={(e) => onUpdateConfig('subjectProfile', e.target.value as SubjectProfileId)}
              data-testid="subject-profile-select"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              {Object.values(SUBJECT_PROFILES).map((prof) => (
                <option key={prof.id} value={prof.id}>
                  {prof.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              {SUBJECT_PROFILES[config.subjectProfile].description}
            </p>
          </div>

          <div className="flex flex-col justify-center">
            <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={config.autoDoubleCheckCritical}
                onChange={(e) => onUpdateConfig('autoDoubleCheckCritical', e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#1E3A5F]"
              />
              <span className="inline-flex flex-col">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                  CRITICAL 이슈 상위 모델 자동 더블체크
                </span>
                <span className="mt-0.5 text-[11px] font-normal text-slate-500">
                  치명 결함 문항만 gemini-4-hydrogen으로 2차 교차 검증해 오탐을 최소화합니다.
                </span>
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Track 2: 이원목적분류표·정답표 파일(.hwpx/.csv/.pdf) 통합 자동 추출 바 */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <FileSpreadsheet className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            <span className="font-semibold text-slate-800">
              이원목적분류표·정답표 파일 자동 추출 (.hwpx / .csv / .pdf)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={blueprintFileInputRef}
              type="file"
              accept=".hwpx,.csv,.tsv,.txt,application/pdf,image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportBlueprintFile(f);
                if (blueprintFileInputRef.current) blueprintFileInputRef.current.value = '';
              }}
              className="sr-only"
              data-testid="blueprint-file-input"
            />
            <button
              type="button"
              disabled={isImportingBlueprint || isRunning}
              onClick={() => blueprintFileInputRef.current?.click()}
              data-testid="blueprint-import-btn"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {isImportingBlueprint ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isImportingBlueprint ? '추출 중...' : '분류표·정답표 불러오기'}</span>
            </button>
          </div>
        </div>

        {config.blueprintExpectations.length > 0 ? (
          <div
            data-testid="blueprint-linked-badge"
            className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              분류표 {config.blueprintExpectations.length}문항 연동 완료 — 원안지 배점 vs 분류표 배점 교차 검산 활성
            </span>
            <button
              type="button"
              onClick={onClearBlueprintExpectations}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-800 hover:underline"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              연동 해제
            </button>
          </div>
        ) : (
          <p className="mt-1.5 text-[11px] text-slate-500">
            한글(.hwpx) 이원목적분류표나 CSV를 올리면 API 키 없이도 정답·성취기준·예정 배점을 즉시 파싱해 원안지 배점
            불일치를 자동 검출합니다.
          </p>
        )}
      </div>

      {/* 정답표 & 이원목적분류표 입력 */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="answer-key-input" className="text-xs font-semibold text-slate-700">
              3. 출제자 정답표 (블라인드 대조용)
            </label>
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              CSV 불러오기
            </button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={(e) => handleCsvUpload(e.target.files)}
              className="sr-only"
            />
          </div>
          <textarea
            id="answer-key-input"
            rows={4}
            value={config.answerKeyText}
            onChange={(e) => onUpdateConfig('answerKeyText', e.target.value)}
            placeholder={'1, 3\n2, 5\n3, ①\n서술형 1: x = 4'}
            className="w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Stage 2 독립 풀이 중에는 AI에게 비공개되며, 풀이 완료 후 자동 교차 대조됩니다.
          </p>
        </div>

        <div>
          <label htmlFor="blueprint-input" className="block text-xs font-semibold text-slate-700 mb-1">
            4. 이원목적분류표 / 성취기준 (선택)
          </label>
          <textarea
            id="blueprint-input"
            rows={4}
            value={config.blueprintText}
            onChange={(e) => onUpdateConfig('blueprintText', e.target.value)}
            placeholder={'[12수Ⅰ01-01] 거듭제곱과 거듭제곱근...\n[12수Ⅰ01-03] 로그의 뜻과 성질...'}
            className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            미입력 시 교과·학년 교육과정 성취기준을 기준으로 이탈 및 난이도 균형을 추정 분석합니다.
          </p>
        </div>
      </div>

      {/* 5. 서술형·논술형 채점기준표(루브릭) 입력 */}
      <div className="mt-3">
        <label htmlFor="rubric-input" className="block text-xs font-semibold text-slate-700 mb-1">
          5. 서술형·논술형 채점기준표(루브릭) (선택 — 부분점수 논란·가상 학생 답안 3종 모의 채점)
        </label>
        <textarea
          id="rubric-input"
          rows={3}
          value={config.rubricText}
          onChange={(e) => onUpdateConfig('rubricText', e.target.value)}
          placeholder={'[서술형 1] (10점)\n- 핵심 식 도출: 4점 / 풀이 전개: 3점 / 최종 답: 3점'}
          className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400"
        />
      </div>

      {/* 실행 전 예상 소요 시간·토큰·비용 추정 스트립 */}
      {costEstimate && (
        <div
          data-testid="audit-cost-estimate"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 tabular-nums"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Clock className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
            예상 약 {costEstimate.estimatedSecondsMin}~{costEstimate.estimatedSecondsMax}초 ·{' '}
            {costEstimate.estimatedBatches}배치
            {costEstimate.usesChunkedStage1 ? ' (대용량 5쪽 분할 파싱 적용)' : ''}
          </span>
          <span className="font-semibold text-slate-900">
            예상 토큰 ~{Math.round((costEstimate.estimatedInputTokens + costEstimate.estimatedOutputTokens) / 1000)}k ·{' '}
            무료 티어 전용 (₩0)
          </span>
        </div>
      )}

      {/* 실행 버튼 & 중단 버튼 & 진행 상태 */}
      <div className="mt-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onStartAudit}
            disabled={isRunning || !securityAccepted}
            data-testid="start-audit-btn"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#162D4A] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{isRunning ? '정밀 출제 검토 진행 중...' : '정밀 출제 검토 시작'}</span>
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={onAbortAudit}
              data-testid="abort-audit-btn"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 hover:bg-red-100"
            >
              <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>중단</span>
            </button>
          )}
        </div>

        {progress.stage !== 'idle' && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-lg border px-3.5 py-2.5 text-xs ${
              progress.stage === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : progress.stage === 'completed'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-blue-200 bg-blue-50 text-blue-900'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-medium">
              <span>{progress.message}</span>
              <span className="tabular-nums font-semibold">{progress.percent}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
              <div
                className={`h-full transition-all duration-300 ${
                  progress.stage === 'error'
                    ? 'bg-red-600'
                    : progress.stage === 'completed'
                      ? 'bg-emerald-600'
                      : 'bg-blue-600'
                }`}
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
