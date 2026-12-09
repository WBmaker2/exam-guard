import { useRef } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSearch,
  GitCompareArrows,
  Sparkles,
  TrendingDown,
  Upload,
  X,
} from 'lucide-react';
import type {
  AuditSeverity,
  ItemDiffStatus,
  SavedLocalSessionMeta,
  SessionDiffReport,
} from '../../types/examAudit';
import { MathText } from '../MathText';

interface VersionDiffTabProps {
  diffReport: SessionDiffReport | null;
  savedSessions: SavedLocalSessionMeta[];
  onImportBaselineFile: (file: File) => void;
  onSelectLocalBaseline: (id: string) => void;
  onLoadDemoBaseline: () => void;
  onClearBaseline: () => void;
  onJumpToPage: (pageNumber: number, itemNumber: string) => void;
}

const DIFF_STATUS_META: Record<
  ItemDiffStatus,
  { label: string; badgeCls: string; icon: typeof CheckCircle2 }
> = {
  RESOLVED: {
    label: '해결됨',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  PERSISTING: {
    label: '미해결 잔존',
    badgeCls: 'bg-red-50 text-red-800 border-red-200',
    icon: AlertOctagon,
  },
  NEW_ISSUE: {
    label: '신규 결함 발생',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-300',
    icon: AlertTriangle,
  },
  REGRESSED: {
    label: '심각도 악화',
    badgeCls: 'bg-red-100 text-red-900 border-red-300',
    icon: AlertOctagon,
  },
  IMPROVED: {
    label: '심각도 완화',
    badgeCls: 'bg-blue-50 text-blue-800 border-blue-200',
    icon: TrendingDown,
  },
  UNCHANGED_PASS: {
    label: '연속 이상없음',
    badgeCls: 'bg-slate-100 text-slate-600 border-slate-200',
    icon: CheckCircle2,
  },
};

function sevText(sev: AuditSeverity | null): string {
  if (!sev) return '없음';
  if (sev === 'CRITICAL') return '치명';
  if (sev === 'WARNING') return '주의';
  if (sev === 'INFO') return '참고';
  return '정상';
}

export function VersionDiffTab({
  diffReport,
  savedSessions,
  onImportBaselineFile,
  onSelectLocalBaseline,
  onLoadDemoBaseline,
  onClearBaseline,
  onJumpToPage,
}: VersionDiffTabProps) {
  const baselineInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (files: FileList | null) => {
    const f = files?.[0];
    if (f) onImportBaselineFile(f);
    if (baselineInputRef.current) baselineInputRef.current.value = '';
  };

  if (!diffReport) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 text-[#1E3A5F]">
            <GitCompareArrows className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              1차 원안지 검토 세션과 현재(2차) 원안지 수정 반영 비교
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 max-w-lg mx-auto">
              이전 검토 결과(<code className="rounded bg-white px-1 py-0.5">.examguard.json</code>)를 기준선으로
              불러오면, 1차에서 지적된 치명·주의 결함이 실제로 해소되었는지와 수정 과정에서 새로 발생한 오류를 자동
              대조합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <input
              ref={baselineInputRef}
              type="file"
              accept=".json,.examguard.json,application/json"
              onChange={(e) => handleFile(e.target.files)}
              className="sr-only"
              data-testid="diff-baseline-input"
            />
            <button
              type="button"
              onClick={() => baselineInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162D4A]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>1차 세션 파일(.examguard.json) 선택</span>
            </button>

            <button
              type="button"
              onClick={onLoadDemoBaseline}
              data-testid="load-demo-diff-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>데모 1차↔2차 비교 체험</span>
            </button>
          </div>
        </div>

        {savedSessions.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="text-xs font-bold text-slate-800">
              브라우저에 임시 저장된 이전 세션을 1차 기준선으로 선택
            </h4>
            <ul className="divide-y divide-slate-100">
              {savedSessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{s.examTitle}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      치명 {s.criticalCount}건 · {new Date(s.savedAt).toLocaleString('ko-KR')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectLocalBaseline(s.id)}
                    className="shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    기준선으로 비교
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  const { summary } = diffReport;
  const changedEntries = diffReport.entries.filter((e) => e.status !== 'UNCHANGED_PASS');

  return (
    <div className="space-y-4">
      {/* 기준선 vs 현재 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="rounded bg-white border border-slate-200 px-2 py-0.5 font-semibold text-slate-700">
            1차 기준: {diffReport.baselineTitle}
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span className="rounded bg-[#1E3A5F] px-2 py-0.5 font-semibold text-white">
            현재(2차): {diffReport.currentTitle}
          </span>
        </div>

        <button
          type="button"
          onClick={onClearBaseline}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>비교 닫기</span>
        </button>
      </div>

      {/* 요약 지표 4칸 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div
          data-testid="diff-resolved-count"
          className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3"
        >
          <div className="text-[11px] font-semibold text-emerald-800">이슈 해결됨</div>
          <div className="mt-0.5 text-xl font-bold tabular-nums text-emerald-900">
            {summary.resolvedCount}건
          </div>
        </div>
        <div
          data-testid="diff-persisting-count"
          className="rounded-xl border border-red-200 bg-red-50/70 p-3"
        >
          <div className="text-[11px] font-semibold text-red-800">미해결 잔존</div>
          <div className="mt-0.5 text-xl font-bold tabular-nums text-red-900">
            {summary.persistingCount}건
          </div>
        </div>
        <div
          data-testid="diff-new-count"
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-3"
        >
          <div className="text-[11px] font-semibold text-amber-800">신규 발생 · 악화</div>
          <div className="mt-0.5 text-xl font-bold tabular-nums text-amber-950">
            {summary.newIssueCount + summary.regressedCount}건
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-semibold text-slate-600">배점 총합 / 치명 변화</div>
          <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
            {summary.scoreBefore.toFixed(1)} → {summary.scoreAfter.toFixed(1)}점
          </div>
          <div className="text-[11px] tabular-nums text-slate-500">
            치명 {summary.criticalBefore}건 → {summary.criticalAfter}건
          </div>
        </div>
      </div>

      {/* 문항별 변경 내역 */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-slate-700">
          변동 및 미해결 문항 상세 ({changedEntries.length}문항)
        </h3>

        {changedEntries.length === 0 ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center text-xs font-medium text-emerald-900">
            1차와 2차 모두 전 문항에서 결함이 발견되지 않았습니다.
          </div>
        ) : (
          changedEntries.map((entry) => {
            const meta = DIFF_STATUS_META[entry.status];
            const Icon = meta.icon;
            return (
              <article
                key={entry.itemNumber}
                data-testid={`diff-card-${entry.itemNumber}`}
                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold ${meta.badgeCls}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {meta.label}
                    </span>
                    <span className="text-sm font-bold text-slate-900">{entry.itemNumber}번</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {sevText(entry.beforeSeverity)} → {sevText(entry.afterSeverity)}
                    </span>
                    {entry.beforePoints !== entry.afterPoints && (
                      <span className="rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-800 tabular-nums">
                        배점 {entry.beforePoints ?? '-'} → {entry.afterPoints ?? '-'}점
                      </span>
                    )}
                    {entry.beforeTeacherAnswer !== entry.afterTeacherAnswer && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        정답 {entry.beforeTeacherAnswer || '-'} → {entry.afterTeacherAnswer || '-'}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onJumpToPage(entry.pageNumber, entry.itemNumber)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileSearch className="h-3 w-3" aria-hidden="true" />
                    <span>{entry.pageNumber}쪽 보기</span>
                  </button>
                </div>

                {entry.resolvedIssues.length > 0 && (
                  <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 p-2.5 text-emerald-950">
                    <div className="font-semibold mb-1">해결 완료된 1차 지적 사항</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {entry.resolvedIssues.map((txt, idx) => (
                        <li key={idx} className="line-through decoration-emerald-600/60">
                          <MathText text={txt} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {entry.persistingIssues.length > 0 && (
                  <div className="rounded-lg bg-red-50/60 border border-red-200/80 p-2.5 text-red-950">
                    <div className="font-semibold mb-1">2차에도 남아있는 미해결 지적 사항</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {entry.persistingIssues.map((txt, idx) => (
                        <li key={idx}>
                          <MathText text={txt} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {entry.newIssues.length > 0 && (
                  <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 p-2.5 text-amber-950">
                    <div className="font-semibold mb-1">2차 수정 과정에서 새로 감지된 지적 사항</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {entry.newIssues.map((txt, idx) => (
                        <li key={idx}>
                          <MathText text={txt} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
