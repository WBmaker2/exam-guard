import { useId, useMemo } from 'react';
import { CheckSquare, Square } from 'lucide-react';
import type { AuditSeverity, ExamItemAudit } from '../../types/examAudit';

interface FullComparisonTabProps {
  audits: ExamItemAudit[];
  highlightedItemNumber: string | null;
  onJumpToPage: (pageNumber: number, itemNumber: string) => void;
  onToggleResolved: (itemNumber: string) => void;
}

const MATCH_LABEL: Record<ExamItemAudit['answerMatchStatus'], { text: string; cls: string }> = {
  MATCH: { text: '일치', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  MISMATCH: { text: '정답 불일치', cls: 'bg-red-50 text-red-800 border-red-200' },
  MULTIPLE_ANSWERS: { text: '복수정답 의심', cls: 'bg-red-50 text-red-800 border-red-200' },
  NO_ANSWER: { text: '정답 없음', cls: 'bg-red-50 text-red-800 border-red-200' },
  UNVERIFIED: { text: '정답표 미입력', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

const SEV_LABEL: Record<AuditSeverity, { text: string; cls: string }> = {
  CRITICAL: { text: '치명', cls: 'bg-red-100 text-red-900' },
  WARNING: { text: '주의', cls: 'bg-amber-100 text-amber-900' },
  INFO: { text: '참고', cls: 'bg-blue-100 text-blue-900' },
  PASS: { text: '이상없음', cls: 'bg-emerald-100 text-emerald-900' },
};

export function FullComparisonTab({
  audits,
  highlightedItemNumber,
  onJumpToPage,
  onToggleResolved,
}: FullComparisonTabProps) {
  const captionId = useId();

  const sortedAudits = useMemo(() => {
    return [...audits].sort((a, b) =>
      a.itemNumber.localeCompare(b.itemNumber, 'ko', { numeric: true })
    );
  }, [audits]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>문항 행을 클릭하면 좌측 원안지 PDF의 해당 페이지로 즉시 이동합니다.</span>
        <span className="tabular-nums font-medium text-slate-700">
          수정 완료 {audits.filter((a) => a.resolved).length} / {audits.length}문항
        </span>
      </div>

      {/* Modern Web Guidance: semantic responsive table with region, tabindex=0, sticky headers */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="eg-table-wrapper"
      >
        <table className="eg-table">
          <caption id={captionId} className="sr-only">
            전 문항 출제자 정답 및 AI 독립 검산 대조표
          </caption>
          <thead>
            <tr>
              <th scope="col">문항</th>
              <th scope="col">쪽</th>
              <th scope="col">유형</th>
              <th scope="col">배점</th>
              <th scope="col">출제자 정답</th>
              <th scope="col">AI 검산</th>
              <th scope="col">대조 판정</th>
              <th scope="col">심각도</th>
              <th scope="col">확인</th>
            </tr>
          </thead>
          <tbody>
            {sortedAudits.map((item) => {
              const match = MATCH_LABEL[item.answerMatchStatus];
              const sev = SEV_LABEL[item.severity];
              const isSelected = highlightedItemNumber === item.itemNumber;

              return (
                <tr
                  key={item.itemNumber}
                  data-selected={isSelected ? 'true' : undefined}
                  onClick={() => onJumpToPage(item.pageNumber, item.itemNumber)}
                  className="cursor-pointer transition-colors"
                >
                  <th scope="row" className="tabular-nums text-slate-900">
                    {item.itemNumber}번
                  </th>
                  <td data-label="쪽" className="tabular-nums text-slate-600">
                    {item.pageNumber}쪽
                  </td>
                  <td data-label="유형" className="text-slate-700">
                    {item.itemType}
                  </td>
                  <td data-label="배점" className="tabular-nums font-medium text-slate-800">
                    {item.points.toFixed(1)}
                  </td>
                  <td data-label="출제자 정답" className="font-mono text-xs font-semibold text-slate-900">
                    {item.teacherAnswer || '-'}
                  </td>
                  <td data-label="AI 검산" className="font-mono text-xs font-semibold text-slate-900">
                    {item.aiDerivedAnswers.length > 0 ? item.aiDerivedAnswers.join(', ') : '없음'}
                  </td>
                  <td data-label="대조 판정">
                    <span
                      className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${match.cls}`}
                    >
                      {match.text}
                    </span>
                  </td>
                  <td data-label="심각도">
                    <span className={`inline-flex rounded px-2 py-0.5 text-[11px] font-bold ${sev.cls}`}>
                      {sev.text}
                    </span>
                  </td>
                  <td
                    data-label="확인"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleResolved(item.itemNumber)}
                      aria-label={`${item.itemNumber}번 수정 완료 표시`}
                      className="rounded p-1 text-slate-600 hover:bg-slate-100"
                    >
                      {item.resolved ? (
                        <CheckSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
