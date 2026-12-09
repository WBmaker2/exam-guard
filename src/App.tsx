import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  Printer,
  RotateCcw,
  Save,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { PdfPreviewPane } from './components/PdfPreviewPane';
import { SecurityNoticeModal } from './components/SecurityNoticeModal';
import { SessionManagerBar } from './components/SessionManagerBar';
import { UploadAndSetupPanel } from './components/UploadAndSetupPanel';
import { OfficialPrintReport } from './components/print/OfficialPrintReport';
import { AuditFeedTab } from './components/tabs/AuditFeedTab';
import { BlueprintAnalysisTab } from './components/tabs/BlueprintAnalysisTab';
import { FullComparisonTab } from './components/tabs/FullComparisonTab';
import { VersionDiffTab } from './components/tabs/VersionDiffTab';
import { useExamAudit } from './hooks/useExamAudit';
import { downloadIssuesCsv } from './services/export/csvExporter';
import { downloadAuditReportHwpx } from './services/hwpx/auditHwpxBuilder';
import type { ApiTier } from './types/examAudit';

type WorkspaceTabId = 'feed' | 'comparison' | 'blueprint' | 'diff';

const TIER_BADGE: Record<ApiTier, { label: string; cls: string }> = {
  free: {
    label: '무료 티어 (형성·모의평가 전용)',
    cls: 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100',
  },
  paid: {
    label: '유료 티어 (데이터 미학습)',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100',
  },
  institutional: {
    label: '기관 승인 환경',
    cls: 'border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100',
  },
};

export default function App() {
  const {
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
    diffReport,
    remoteFiles,
    isDeletingRemoteFiles,
    reAuditingItemNumber,
    isImportingBlueprint,
    activeRoiCrop,
    savedSessions,
    startAudit,
    loadDemoSession,
    addCustomMaskBox,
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
    saveCurrentSessionLocally,
    loadSavedLocalSession,
    deleteSavedLocalSession,
    clearSavedLocalSessions,
    exportSessionFile,
    importSessionFile,
    jumpToItemPage,
    cleanupAllRemoteFiles,
    resetSession,
  } = useExamAudit();

  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('feed');
  const [setupExpanded, setSetupExpanded] = useState(false);
  const [isExportingHwpx, setIsExportingHwpx] = useState(false);
  const headerImportInputRef = useRef<HTMLInputElement>(null);

  const tabButtonRefs = useRef<Record<WorkspaceTabId, HTMLButtonElement | null>>({
    feed: null,
    comparison: null,
    blueprint: null,
    diff: null,
  });
  const panelRefs = useRef<Record<WorkspaceTabId, HTMLDivElement | null>>({
    feed: null,
    comparison: null,
    blueprint: null,
    diff: null,
  });

  // hidden="until-found" 패널에서 브라우저 Ctrl+F(beforematch) 검색 시 자동 탭 전환
  useEffect(() => {
    const entries: Array<[WorkspaceTabId, HTMLDivElement | null]> = [
      ['feed', panelRefs.current.feed],
      ['comparison', panelRefs.current.comparison],
      ['blueprint', panelRefs.current.blueprint],
      ['diff', panelRefs.current.diff],
    ];
    const cleanups: Array<() => void> = [];

    for (const [id, el] of entries) {
      if (!el) continue;
      const handler = () => setActiveTab(id);
      el.addEventListener('beforematch', handler);
      cleanups.push(() => el.removeEventListener('beforematch', handler));
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [result]);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const order: WorkspaceTabId[] = ['feed', 'comparison', 'blueprint', 'diff'];
    const currentIdx = order.indexOf(activeTab);
    let nextIdx = currentIdx;

    if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % order.length;
    else if (event.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + order.length) % order.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = order.length - 1;
    else return;

    event.preventDefault();
    const nextTab = order[nextIdx];
    setActiveTab(nextTab);
    tabButtonRefs.current[nextTab]?.focus();
  };

  const handleDownloadHwpx = async () => {
    if (!result) return;
    setIsExportingHwpx(true);
    try {
      await downloadAuditReportHwpx(result);
    } catch (err) {
      setErrorMessage(
        `HWPX 검토 의견서 생성 중 오류가 발생했습니다: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsExportingHwpx(false);
    }
  };

  const tierInfo = TIER_BADGE[config.apiTier];
  const criticalCount = result?.audits.filter((a) => a.severity === 'CRITICAL').length ?? 0;
  const warningCount = result?.audits.filter((a) => a.severity === 'WARNING').length ?? 0;
  const visualPageCount = result?.visualVerifiedPages?.length ?? 0;

  return (
    <>
      {/* 화면용 인터랙티브 워크스페이스 (인쇄 시 숨김) */}
      <div className="screen-only-workspace min-h-dvh flex flex-col bg-[#F6F7F9] text-slate-900">
        {/* 보안 경고 & 티어 확인 네이티브 <dialog> */}
        <SecurityNoticeModal
          open={securityModalOpen}
          alreadyAccepted={securityAccepted}
          initialTier={config.apiTier}
          onConfirm={acceptSecurityGate}
          onClose={() => setSecurityModalOpen(false)}
        />

        {/* 상단 보안 & 상태 바 */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            {/* 브랜드 타이틀 */}
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E3A5F] text-white">
                <Shield className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight text-slate-900">ExamGuard</h1>
                  <span className="hidden sm:inline text-xs font-medium text-slate-500">
                    지필평가 출제 원안지 사전 검토관
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  블라인드 독립 풀이 · 도표 ROI 대조 · Python 검산 · OWPML 검토 의견서
                </p>
              </div>
            </div>

            {/* 우측 보안 배지 & 내보내기 액션 */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSecurityModalOpen(true)}
                data-testid="tier-status-badge"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${tierInfo.cls}`}
              >
                {config.apiTier === 'free' ? (
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{tierInfo.label}</span>
              </button>

              <button
                type="button"
                onClick={cleanupAllRemoteFiles}
                disabled={remoteFiles.length === 0 || isDeletingRemoteFiles}
                title="20MB 초과로 Files API에 임시 업로드된 원안지 파일을 Google 서버에서 즉시 영구 삭제합니다."
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  remoteFiles.length > 0
                    ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                    : 'border-slate-200 bg-slate-50 text-slate-500 cursor-default'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isDeletingRemoteFiles
                    ? '삭제 중...'
                    : remoteFiles.length > 0
                      ? `업로드 파일 즉시 삭제 (${remoteFiles.length})`
                      : '서버 파일 없음'}
                </span>
              </button>

              <div className="h-5 w-px bg-slate-200 hidden sm:block" aria-hidden="true" />

              <button
                type="button"
                onClick={handleDownloadHwpx}
                disabled={!result || isExportingHwpx}
                data-testid="download-hwpx-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#162D4A] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isExportingHwpx ? '생성 중...' : '검토 의견서 .hwpx'}</span>
              </button>

              <button
                type="button"
                onClick={() => result && downloadIssuesCsv(result)}
                disabled={!result}
                data-testid="download-csv-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>이슈 CSV</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                disabled={!result}
                data-testid="print-official-report-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden md:inline">A4 공문 인쇄</span>
              </button>
            </div>
          </div>
        </header>

        {/* 전역 오류 배너 */}
        {errorMessage && (
          <div role="alert" className="no-print mx-auto mt-3 w-full max-w-[1600px] px-4 sm:px-6">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="shrink-0 text-xs font-semibold text-red-700 hover:underline"
              >
                닫기
              </button>
            </div>
          </div>
        )}

        {/* 전역 상태 알림 배너 */}
        {statusNotice && (
          <div
            role="status"
            aria-live="polite"
            data-testid="status-notice-banner"
            className="no-print mx-auto mt-3 w-full max-w-[1600px] px-4 sm:px-6"
          >
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>{statusNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                className="shrink-0 text-xs font-semibold text-emerald-800 hover:underline"
              >
                닫기
              </button>
            </div>
          </div>
        )}

        {/* 메인 좌우 분할 워크스페이스 (좌 42% / 우 58%) */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4 sm:px-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[42%_minmax(0,1fr)] items-start">
            {/* 좌측 패널 (42%): PDF 미리보기(자유 마스킹 & ROI 크롭) & 결정론적 배점 검산 요약 */}
            <div className="no-print">
              <PdfPreviewPane
                file={selectedFile}
                currentPage={currentPdfPage}
                onPageChange={setCurrentPdfPage}
                highlightedItemNumber={highlightedItemNumber}
                maskHeaderEnabled={config.maskHeaderEnabled}
                maskTopPercent={config.maskTopPercent}
                maskAllPages={config.maskAllPages}
                maskFooterEnabled={config.maskFooterEnabled}
                maskFooterPercent={config.maskFooterPercent}
                customMaskBoxes={config.customMaskBoxes}
                onAddCustomMaskBox={addCustomMaskBox}
                onRemoveCustomMaskBox={removeCustomMaskBox}
                onToggleCustomMaskScope={toggleCustomMaskScope}
                activeRoiCrop={activeRoiCrop}
                onCaptureRoiCrop={captureRoiCrop}
                onClearRoiCrop={clearRoiCrop}
                metaVerification={result?.metaVerification ?? null}
              />
            </div>

            {/* 우측 패널 (58%): 입력 설정 + 4-Tab 검토 워크스페이스 */}
            <div className="space-y-4 min-w-0">
              {!result ? (
                <>
                  <UploadAndSetupPanel
                    securityAccepted={securityAccepted}
                    onOpenSecurityModal={() => setSecurityModalOpen(true)}
                    config={config}
                    onUpdateConfig={updateConfig}
                    selectedFile={selectedFile}
                    onSelectFile={selectExamFile}
                    onStartAudit={startAudit}
                    onLoadDemo={loadDemoSession}
                    isImportingBlueprint={isImportingBlueprint}
                    onImportBlueprintFile={importBlueprintFile}
                    onClearBlueprintExpectations={clearBlueprintExpectations}
                    progress={progress}
                  />

                  <SessionManagerBar
                    savedSessions={savedSessions}
                    onLoadLocalSession={loadSavedLocalSession}
                    onDeleteLocalSession={deleteSavedLocalSession}
                    onClearAllLocalSessions={clearSavedLocalSessions}
                    onImportSessionFile={importSessionFile}
                  />
                </>
              ) : (
                <>
                  {/* 검토 결과 헤더 요약 바 */}
                  <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold tracking-tight text-slate-900">
                            {result.examTitle}
                          </h2>
                          {result.isDemoData && (
                            <span className="rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                              샘플 체험 데이터
                            </span>
                          )}
                          {visualPageCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                              <ImageIcon className="h-3 w-3" aria-hidden="true" />
                              도표 이미지 {visualPageCount}쪽 검산
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-600 tabular-nums">
                          {result.subject} · {result.grade} · 총 {result.audits.length}문항 검토 완료 ·{' '}
                          <strong className={criticalCount > 0 ? 'text-red-700' : 'text-emerald-700'}>
                            치명 {criticalCount}건
                          </strong>
                          {' / '}
                          <strong className={warningCount > 0 ? 'text-amber-700' : 'text-slate-700'}>
                            주의 {warningCount}건
                          </strong>
                        </p>
                      </div>

                      <div className="no-print flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={saveCurrentSessionLocally}
                          data-testid="save-session-local-btn"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>임시 저장</span>
                        </button>

                        <button
                          type="button"
                          onClick={exportSessionFile}
                          data-testid="export-session-json-btn"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>세션 .json</span>
                        </button>

                        <input
                          ref={headerImportInputRef}
                          type="file"
                          accept=".json,.examguard.json,application/json"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) importSessionFile(f);
                            if (headerImportInputRef.current) headerImportInputRef.current.value = '';
                          }}
                          className="sr-only"
                        />
                        <button
                          type="button"
                          onClick={() => headerImportInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>세션 열기</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSetupExpanded((v) => !v)}
                          data-testid="toggle-setup-btn"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{setupExpanded ? '설정 접기' : '설정'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={resetSession}
                          data-testid="reset-session-btn"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>새 검토</span>
                        </button>
                      </div>
                    </div>
                  </section>

                  {setupExpanded && (
                    <div className="no-print">
                      <UploadAndSetupPanel
                        securityAccepted={securityAccepted}
                        onOpenSecurityModal={() => setSecurityModalOpen(true)}
                        config={config}
                        onUpdateConfig={updateConfig}
                        selectedFile={selectedFile}
                        onSelectFile={selectExamFile}
                        onStartAudit={startAudit}
                        onLoadDemo={loadDemoSession}
                        isImportingBlueprint={isImportingBlueprint}
                        onImportBlueprintFile={importBlueprintFile}
                        onClearBlueprintExpectations={clearBlueprintExpectations}
                        progress={progress}
                        compact
                      />
                    </div>
                  )}

                  {/* 4-Tab 검토 워크스페이스 */}
                  <section
                    aria-label="출제 검토 결과 워크스페이스"
                    className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden"
                  >
                    <div
                      role="tablist"
                      aria-label="검토 분석 보기 전환"
                      onKeyDown={handleTabKeyDown}
                      className="no-print bg-slate-50/70 px-4 pt-1"
                    >
                      <button
                        ref={(el) => {
                          tabButtonRefs.current.feed = el;
                        }}
                        type="button"
                        role="tab"
                        id="tab-feed"
                        aria-selected={activeTab === 'feed'}
                        tabIndex={activeTab === 'feed' ? 0 : -1}
                        onClick={() => setActiveTab('feed')}
                        className="px-3.5 py-3 text-sm font-semibold text-slate-600 transition-colors hover:text-slate-900"
                      >
                        이슈 우선 검토 ({criticalCount + warningCount})
                      </button>

                      <button
                        ref={(el) => {
                          tabButtonRefs.current.comparison = el;
                        }}
                        type="button"
                        role="tab"
                        id="tab-comparison"
                        aria-selected={activeTab === 'comparison'}
                        tabIndex={activeTab === 'comparison' ? 0 : -1}
                        onClick={() => setActiveTab('comparison')}
                        className="px-3.5 py-3 text-sm font-semibold text-slate-600 transition-colors hover:text-slate-900"
                      >
                        문항별 대조표 ({result.audits.length})
                      </button>

                      <button
                        ref={(el) => {
                          tabButtonRefs.current.blueprint = el;
                        }}
                        type="button"
                        role="tab"
                        id="tab-blueprint"
                        aria-selected={activeTab === 'blueprint'}
                        tabIndex={activeTab === 'blueprint' ? 0 : -1}
                        onClick={() => setActiveTab('blueprint')}
                        className="px-3.5 py-3 text-sm font-semibold text-slate-600 transition-colors hover:text-slate-900"
                      >
                        분류표 · 난이도
                      </button>

                      <button
                        ref={(el) => {
                          tabButtonRefs.current.diff = el;
                        }}
                        type="button"
                        role="tab"
                        id="tab-diff"
                        aria-selected={activeTab === 'diff'}
                        tabIndex={activeTab === 'diff' ? 0 : -1}
                        onClick={() => setActiveTab('diff')}
                        className="px-3.5 py-3 text-sm font-semibold text-slate-600 transition-colors hover:text-slate-900"
                      >
                        1차↔2차 비교{diffReport ? ` (${diffReport.summary.resolvedCount} 해결)` : ''}
                      </button>
                    </div>

                    <div
                      ref={(el) => {
                        panelRefs.current.feed = el;
                      }}
                      role="tabpanel"
                      aria-labelledby="tab-feed"
                      hidden={activeTab !== 'feed' ? ('until-found' as unknown as boolean) : false}
                    >
                      <div className="p-4 sm:p-5">
                        <AuditFeedTab
                          audits={result.audits}
                          highlightedItemNumber={highlightedItemNumber}
                          hasApiKey={Boolean(config.apiKey.trim())}
                          reAuditingItemNumber={reAuditingItemNumber}
                          activeRoiCrop={activeRoiCrop}
                          onClearRoiCrop={clearRoiCrop}
                          onJumpToPage={jumpToItemPage}
                          onToggleResolved={toggleItemResolved}
                          onUpdateTeacherNote={updateItemTeacherNote}
                          onReconcileAnswerLocally={reconcileTeacherAnswerLocally}
                          onReAuditWithAi={reAuditItemWithAi}
                        />
                      </div>
                    </div>

                    <div
                      ref={(el) => {
                        panelRefs.current.comparison = el;
                      }}
                      role="tabpanel"
                      aria-labelledby="tab-comparison"
                      hidden={
                        activeTab !== 'comparison' ? ('until-found' as unknown as boolean) : false
                      }
                    >
                      <div className="p-4 sm:p-5">
                        <FullComparisonTab
                          audits={result.audits}
                          highlightedItemNumber={highlightedItemNumber}
                          onJumpToPage={jumpToItemPage}
                          onToggleResolved={toggleItemResolved}
                        />
                      </div>
                    </div>

                    <div
                      ref={(el) => {
                        panelRefs.current.blueprint = el;
                      }}
                      role="tabpanel"
                      aria-labelledby="tab-blueprint"
                      hidden={
                        activeTab !== 'blueprint' ? ('until-found' as unknown as boolean) : false
                      }
                    >
                      <div className="p-4 sm:p-5">
                        <BlueprintAnalysisTab
                          report={result.blueprintReport}
                          audits={result.audits}
                          onJumpToPage={jumpToItemPage}
                        />
                      </div>
                    </div>

                    <div
                      ref={(el) => {
                        panelRefs.current.diff = el;
                      }}
                      role="tabpanel"
                      aria-labelledby="tab-diff"
                      hidden={activeTab !== 'diff' ? ('until-found' as unknown as boolean) : false}
                    >
                      <div className="p-4 sm:p-5">
                        <VersionDiffTab
                          diffReport={diffReport}
                          savedSessions={savedSessions}
                          onImportBaselineFile={loadBaselineSessionFile}
                          onSelectLocalBaseline={selectLocalBaselineSession}
                          onLoadDemoBaseline={loadDemoBaseline}
                          onClearBaseline={clearBaselineSession}
                          onJumpToPage={jumpToItemPage}
                        />
                      </div>
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* Track 1: A4 공문서 결재 전용 인쇄 보고서 (화면에서는 숨기고 @media print 시에만 출력) */}
      {result && <OfficialPrintReport result={result} diffReport={diffReport} />}
    </>
  );
}
