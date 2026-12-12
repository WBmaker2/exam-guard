import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Code2,
  FileSearch,
  Image as ImageIcon,
  Info,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Square,
} from 'lucide-react';
import type { AuditSeverity, ExamItemAudit, RoiCropSelection } from '../../types/examAudit';
import { MathText } from '../MathText';

interface AuditFeedTabProps {
  audits: ExamItemAudit[];
  highlightedItemNumber: string | null;
  hasApiKey: boolean;
  reAuditingItemNumber: string | null;
  doubleCheckingItemNumber: string | null;
  activeRoiCrop: RoiCropSelection | null;
  onClearRoiCrop: () => void;
  onJumpToPage: (pageNumber: number, itemNumber: string) => void;
  onToggleResolved: (itemNumber: string) => void;
  onUpdateTeacherNote: (itemNumber: string, note: string) => void;
  onReconcileAnswerLocally: (itemNumber: string, updatedAnswer: string) => void;
  onReAuditWithAi: (
    itemNumber: string,
    updatedAnswer: string,
    customInstruction?: string,
    useRoiCrop?: boolean
  ) => void;
  onDoubleCheckCritical: (itemNumber: string) => void;
}

type FilterOption = 'ALL' | AuditSeverity;

const SEVERITY_ORDER: Record<AuditSeverity, number> = {
  CRITICAL: 0,
  WARNING: 1,
  INFO: 2,
  PASS: 3,
};

const SEVERITY_META: Record<
  AuditSeverity,
  { label: string; pillClass: string; icon: typeof AlertOctagon }
> = {
  CRITICAL: {
    label: '치명',
    pillClass: 'bg-red-50 text-red-800 border-red-200',
    icon: AlertOctagon,
  },
  WARNING: {
    label: '주의',
    pillClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  INFO: {
    label: '참고',
    pillClass: 'bg-blue-50 text-blue-800 border-blue-200',
    icon: Info,
  },
  PASS: {
    label: '이상없음',
    pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
};

export function AuditFeedTab({
  audits,
  highlightedItemNumber,
  hasApiKey,
  reAuditingItemNumber,
  doubleCheckingItemNumber,
  activeRoiCrop,
  onClearRoiCrop,
  onJumpToPage,
  onToggleResolved,
  onUpdateTeacherNote,
  onReconcileAnswerLocally,
  onReAuditWithAi,
  onDoubleCheckCritical,
}: AuditFeedTabProps) {
  const [filter, setFilter] = useState<FilterOption>('ALL');
  const [hideResolved, setHideResolved] = useState(false);
  const [expandedSolutions, setExpandedSolutions] = useState<Record<string, boolean>>({});
  const [expandedCodeLogs, setExpandedCodeLogs] = useState<Record<string, boolean>>({});
  const [openReAuditPanels, setOpenReAuditPanels] = useState<Record<string, boolean>>({});
  const [openNotePanels, setOpenNotePanels] = useState<Record<string, boolean>>({});
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [draftPrompts, setDraftPrompts] = useState<Record<string, string>>({});

  const counts = useMemo(() => {
    const map: Record<FilterOption, number> = {
      ALL: audits.length,
      CRITICAL: 0,
      WARNING: 0,
      INFO: 0,
      PASS: 0,
    };
    for (const a of audits) {
      map[a.severity] += 1;
    }
    return map;
  }, [audits]);

  const filteredAudits = useMemo(() => {
    return audits
      .filter((a) => (filter === 'ALL' ? true : a.severity === filter))
      .filter((a) => (hideResolved ? !a.resolved : true))
      .sort((a, b) => {
        const diff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
        if (diff !== 0) return diff;
        return a.itemNumber.localeCompare(b.itemNumber, 'ko', { numeric: true });
      });
  }, [audits, filter, hideResolved]);

  const toggleSolution = (itemNumber: string) => {
    setExpandedSolutions((prev) => ({ ...prev, [itemNumber]: !prev[itemNumber] }));
  };

  const toggleCodeLog = (itemNumber: string) => {
    setExpandedCodeLogs((prev) => ({ ...prev, [itemNumber]: !prev[itemNumber] }));
  };

  const toggleReAuditPanel = (item: ExamItemAudit) => {
    setOpenReAuditPanels((prev) => {
      const next = !prev[item.itemNumber];
      if (next && draftAnswers[item.itemNumber] === undefined) {
        setDraftAnswers((d) => ({ ...d, [item.itemNumber]: item.teacherAnswer }));
      }
      return { ...prev, [item.itemNumber]: next };
    });
  };

  const toggleNotePanel = (itemNumber: string) => {
    setOpenNotePanels((prev) => ({ ...prev, [itemNumber]: !prev[itemNumber] }));
  };

  const filterChips: Array<{ id: FilterOption; label: string }> = [
    { id: 'ALL', label: '전체' },
    { id: 'CRITICAL', label: '치명' },
    { id: 'WARNING', label: '주의' },
    { id: 'INFO', label: '참고' },
    { id: 'PASS', label: '이상없음' },
  ];

  return (
    <div className="space-y-4">
      {/* 필터 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="심각도 필터">
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {counts[chip.id]}
                </span>
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={hideResolved}
            onChange={(e) => setHideResolved(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[#1E3A5F]"
          />
          <span>수정 완료 항목 숨기기</span>
        </label>
      </div>

      {/* 이슈 카드 피드 */}
      {filteredAudits.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-8 text-center">
          <p className="text-sm font-medium text-slate-700">선택한 조건에 해당하는 문항이 없습니다.</p>
          <p className="mt-1 text-xs text-slate-500">다른 심각도 필터를 선택해 전체 문항을 확인해 보세요.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAudits.map((item) => {
            const meta = SEVERITY_META[item.severity];
            const SeverityIcon = meta.icon;
            const isHighlighted = highlightedItemNumber === item.itemNumber;
            const isReAuditing = reAuditingItemNumber === item.itemNumber;
            const isDoubleChecking = doubleCheckingItemNumber === item.itemNumber;
            const solutionOpen =
              expandedSolutions[item.itemNumber] ?? item.severity === 'CRITICAL';
            const codeLogOpen = expandedCodeLogs[item.itemNumber] ?? false;
            const reAuditOpen = openReAuditPanels[item.itemNumber] ?? false;
            const noteOpen = openNotePanels[item.itemNumber] ?? Boolean(item.teacherNote?.trim());
            const draftAnswerVal = draftAnswers[item.itemNumber] ?? item.teacherAnswer;
            const draftPromptVal = draftPrompts[item.itemNumber] ?? '';

            return (
              <article
                key={item.itemNumber}
                data-testid={`audit-card-${item.itemNumber}`}
                className={`rounded-xl border bg-white transition-shadow ${
                  item.resolved
                    ? 'border-slate-200 opacity-75'
                    : isHighlighted
                      ? 'border-blue-500 ring-1 ring-blue-500/30 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* 카드 상단 메타 헤더 */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold ${meta.pillClass}`}
                    >
                      <SeverityIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {meta.label}
                    </span>

                    <button
                      type="button"
                      onClick={() => onJumpToPage(item.pageNumber, item.itemNumber)}
                      data-testid={`jump-page-${item.itemNumber}`}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-blue-700"
                    >
                      <span>{item.itemNumber}번</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
                        {item.pageNumber}쪽 이동
                      </span>
                    </button>

                    <span className="text-xs text-slate-500 tabular-nums">
                      {item.itemType} · {item.points}점
                    </span>

                    {item.curriculumAlignment && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        난이도 {item.curriculumAlignment.estimatedDifficulty}
                      </span>
                    )}

                    {item.visualImageAttached && (
                      <span
                        data-testid={`visual-verified-badge-${item.itemNumber}`}
                        className="inline-flex items-center gap-1 rounded bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-semibold text-sky-800"
                      >
                        <ImageIcon className="h-3 w-3" aria-hidden="true" />
                        도표 이미지 검산
                      </span>
                    )}

                    {item.reAuditedAt && (
                      <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                        재검산 반영됨
                      </span>
                    )}
                  </div>

                  {/* 수정 완료 체크 토글 */}
                  <button
                    type="button"
                    onClick={() => onToggleResolved(item.itemNumber)}
                    aria-pressed={Boolean(item.resolved)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      item.resolved
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {item.resolved ? (
                      <CheckSquare className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    )}
                    <span>{item.resolved ? '수정 완료됨' : '수정 완료 체크'}</span>
                  </button>
                </div>

                {/* 본문 */}
                <div className="px-4 py-3.5 space-y-3">
                  {/* 발문 미리보기 + 정답 대조 스트립 */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="text-sm leading-relaxed text-slate-800 min-w-0 flex-1">
                      <MathText text={item.stem} />
                    </div>

                    <div className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums">
                      <div>
                        <div className="text-[10px] font-medium text-slate-500">출제자 정답</div>
                        <div className="font-bold text-slate-900">
                          {item.teacherAnswer || '미입력'}
                        </div>
                      </div>
                      <span className="text-slate-300">|</span>
                      <div>
                        <div className="text-[10px] font-medium text-slate-500">AI 독립 검산</div>
                        <div
                          className={`font-bold ${
                            item.answerMatchStatus === 'MATCH'
                              ? 'text-emerald-700'
                              : item.answerMatchStatus === 'UNVERIFIED'
                                ? 'text-slate-700'
                                : 'text-red-700'
                          }`}
                        >
                          {item.aiDerivedAnswers.length > 0
                            ? item.aiDerivedAnswers.join(', ')
                            : '정답 없음'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 발견된 이슈 리스트 */}
                  {item.issues.length > 0 && (
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      {item.issues.map((iss, idx) => (
                        <div
                          key={`${item.itemNumber}-iss-${idx}`}
                          className={`rounded-lg border p-3 text-xs leading-relaxed ${
                            iss.severity === 'CRITICAL'
                              ? 'border-red-200 bg-red-50/50 text-red-950'
                              : iss.severity === 'WARNING'
                                ? 'border-amber-200 bg-amber-50/50 text-amber-950'
                                : 'border-blue-200 bg-blue-50/40 text-slate-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 font-semibold">
                            <span>[{iss.category}]</span>
                            {iss.problematicSpan && (
                              <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-normal text-slate-700 border border-slate-200/80">
                                {iss.problematicSpan}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5">
                            <MathText text={iss.description} />
                          </p>
                          {iss.suggestedFix && (
                            <p className="mt-1.5 text-slate-700">
                              <strong className="font-semibold text-slate-900">수정 제안: </strong>
                              <MathText text={iss.suggestedFix} />
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 확장 도구 바 */}
                  <div className="no-print flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                    <button
                      type="button"
                      onClick={() => onJumpToPage(item.pageNumber, item.itemNumber)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <FileSearch className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span>원안지 {item.pageNumber}쪽 보기</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleSolution(item.itemNumber)}
                      aria-expanded={solutionOpen}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span>독립 풀이 검산</span>
                      {solutionOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>

                    {item.codeVerificationLog && (
                      <button
                        type="button"
                        onClick={() => toggleCodeLog(item.itemNumber)}
                        aria-expanded={codeLogOpen}
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-100/70"
                      >
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Python 코드 검산 로그</span>
                        {codeLogOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleReAuditPanel(item)}
                      aria-expanded={reAuditOpen}
                      data-testid={`reaudit-toggle-${item.itemNumber}`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-slate-500 ${isReAuditing ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>정답 수정 · 재검산</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleNotePanel(item.itemNumber)}
                      aria-expanded={noteOpen}
                      data-testid={`note-toggle-${item.itemNumber}`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span>{item.teacherNote?.trim() ? '검토 메모 수정' : '검토 메모'}</span>
                    </button>

                    {item.severity === 'CRITICAL' && (
                      <button
                        type="button"
                        disabled={!hasApiKey || Boolean(doubleCheckingItemNumber)}
                        onClick={() => onDoubleCheckCritical(item.itemNumber)}
                        data-testid={`double-check-btn-${item.itemNumber}`}
                        title={
                          hasApiKey
                            ? '상위 추론 모델(gemini-4-hydrogen)로 오탐 여부를 2차 교차 검증합니다.'
                            : 'API 키 입력 시 상위 모델 2차 더블체크를 실행할 수 있습니다.'
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isDoubleChecking ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isDoubleChecking ? '더블체크 중...' : '상위 모델 더블체크'}</span>
                      </button>
                    )}
                  </div>

                  {/* CRITICAL 2차 상위 모델 교차 검증(더블체크) 결과 카드 */}
                  {item.doubleCheck && (
                    <div
                      data-testid={`double-check-result-${item.itemNumber}`}
                      className={`rounded-lg border p-3 text-xs leading-relaxed ${
                        item.doubleCheck.verdict === 'CONFIRMED'
                          ? 'border-rose-300 bg-rose-50/70 text-rose-950'
                          : item.doubleCheck.verdict === 'POSSIBLE_FALSE_POSITIVE'
                            ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                            : 'border-amber-300 bg-amber-50/70 text-amber-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold mb-1">
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          {item.doubleCheck.verdict === 'CONFIRMED'
                            ? '2차 교차 검증 확정 — 실제 치명 결함 확인됨'
                            : item.doubleCheck.verdict === 'POSSIBLE_FALSE_POSITIVE'
                              ? '2차 교차 검증 소견 — 1차 오탐 가능성 있음 (교사 최종 확인 권장)'
                              : '2차 교차 검증 — 교사 직접 판정 권장'}
                        </span>
                        <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-slate-700 border border-slate-200">
                          {item.doubleCheck.modelUsed} · 도출:{' '}
                          {item.doubleCheck.aiDerivedAnswers.join(', ') || '없음'}
                        </span>
                      </div>
                      <MathText text={item.doubleCheck.summary} />
                    </div>
                  )}

                  {/* 단일 문항 정답 수정 & 정밀 재검산 패널 */}
                  {reAuditOpen && (
                    <div className="no-print rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 space-y-2.5 text-xs">
                      <div className="font-semibold text-slate-900">
                        {item.itemNumber}번 문항 정답표 정정 및 단일 정밀 재검산
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] gap-2.5">
                        <div>
                          <label
                            htmlFor={`reaudit-ans-${item.itemNumber}`}
                            className="block text-[11px] font-semibold text-slate-700 mb-1"
                          >
                            수정할 출제자 정답
                          </label>
                          <input
                            id={`reaudit-ans-${item.itemNumber}`}
                            type="text"
                            value={draftAnswerVal}
                            onChange={(e) =>
                              setDraftAnswers((prev) => ({
                                ...prev,
                                [item.itemNumber]: e.target.value,
                              }))
                            }
                            placeholder="예: 4 또는 x=5"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`reaudit-prompt-${item.itemNumber}`}
                            className="block text-[11px] font-semibold text-slate-700 mb-1"
                          >
                            AI 추가 정밀 확인 요청 (선택 — AI 재검산 시 반영)
                          </label>
                          <input
                            id={`reaudit-prompt-${item.itemNumber}`}
                            type="text"
                            value={draftPromptVal}
                            onChange={(e) =>
                              setDraftPrompts((prev) => ({
                                ...prev,
                                [item.itemNumber]: e.target.value,
                              }))
                            }
                            placeholder="예: 단서 조건을 a>0으로 보완했을 때 유일해가 성립하는지 검산해줘"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      {activeRoiCrop && (
                        <div
                          data-testid={`reaudit-roi-preview-${item.itemNumber}`}
                          className="flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-white p-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={activeRoiCrop.previewDataUrl}
                              alt="첨부될 도표 크롭 ROI"
                              className="h-9 w-14 rounded border border-slate-200 object-contain shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-blue-900">
                                {activeRoiCrop.pageNumber}쪽 고해상도 수동 크롭 도표(ROI) 첨부됨
                              </div>
                              <div className="text-[11px] text-slate-500">
                                AI 정밀 재검산 시 전체 페이지와 함께 확대 도표가 우선 판독됩니다.
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={onClearRoiCrop}
                            className="shrink-0 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            크롭 해제
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onReconcileAnswerLocally(item.itemNumber, draftAnswerVal)}
                          data-testid={`reconcile-local-btn-${item.itemNumber}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          <span>정답표만 즉시 재대조 (API 미사용)</span>
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(reAuditingItemNumber) || !hasApiKey}
                          onClick={() =>
                            onReAuditWithAi(item.itemNumber, draftAnswerVal, draftPromptVal, true)
                          }
                          title={
                            hasApiKey
                              ? '이 문항만 thinking_level=high + Python + 해당 쪽 마스킹 이미지(및 크롭 ROI)로 정밀 재검산합니다.'
                              : 'API 키를 입력하면 AI 정밀 재검산을 사용할 수 있습니다.'
                          }
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A5F] px-3 py-1.5 font-semibold text-white hover:bg-[#162D4A] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                        >
                          {isReAuditing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {isReAuditing
                              ? 'AI 정밀 재검산 중...'
                              : activeRoiCrop
                                ? 'AI 정밀 재검산 (크롭 ROI+Python)'
                                : 'AI 정밀 재검산 (이미지+Python)'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 교차 검토 교사 수정 메모 (.hwpx / CSV / 세션 파일 자동 포함) */}
                  {noteOpen && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs">
                      <label
                        htmlFor={`teacher-note-${item.itemNumber}`}
                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                      >
                        교차 검토 교사 수정 메모 (검토 의견서 .hwpx · CSV · 세션 파일에 자동 포함)
                      </label>
                      <textarea
                        id={`teacher-note-${item.itemNumber}`}
                        rows={2}
                        value={item.teacherNote ?? ''}
                        onChange={(e) => onUpdateTeacherNote(item.itemNumber, e.target.value)}
                        placeholder="예: 2차 원안지에서 보기 ④를 log_2 48로 수정 반영 완료 (출제교사 확인)"
                        className="w-full rounded-md border border-slate-300 bg-white p-2 text-xs text-slate-900 placeholder:text-slate-400"
                      />
                    </div>
                  )}

                  {/* KaTeX 독립 풀이 본문 */}
                  {solutionOpen && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-800">
                      <div className="mb-1 text-[11px] font-semibold text-slate-500">
                        AI 블라인드 독립 풀이 (KaTeX 수식 렌더링)
                      </div>
                      <MathText text={item.independentSolution} />
                    </div>
                  )}

                  {/* Python code_execution 실행 로그 */}
                  {codeLogOpen && item.codeVerificationLog && (
                    <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3 text-slate-100">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Gemini code_execution (Python 샌드박스 검산 기록)</span>
                      </div>
                      <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-slate-200">
                        {item.codeVerificationLog}
                      </pre>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
