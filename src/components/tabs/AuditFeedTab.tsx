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
  Info,
  Square,
} from 'lucide-react';
import type { AuditSeverity, ExamItemAudit } from '../../types/examAudit';
import { MathText } from '../MathText';

interface AuditFeedTabProps {
  audits: ExamItemAudit[];
  highlightedItemNumber: string | null;
  onJumpToPage: (pageNumber: number, itemNumber: string) => void;
  onToggleResolved: (itemNumber: string) => void;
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
  onJumpToPage,
  onToggleResolved,
}: AuditFeedTabProps) {
  const [filter, setFilter] = useState<FilterOption>('ALL');
  const [hideResolved, setHideResolved] = useState(false);
  const [expandedSolutions, setExpandedSolutions] = useState<Record<string, boolean>>({});
  const [expandedCodeLogs, setExpandedCodeLogs] = useState<Record<string, boolean>>({});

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
            const solutionOpen =
              expandedSolutions[item.itemNumber] ?? item.severity === 'CRITICAL';
            const codeLogOpen = expandedCodeLogs[item.itemNumber] ?? false;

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

                  {/* 확장 도구 바: 원안지 위치 이동 / KaTeX 독립 풀이 / Python 검산 로그 */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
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
                  </div>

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
