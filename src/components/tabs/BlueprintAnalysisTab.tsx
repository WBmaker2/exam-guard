import { useId } from 'react';
import { AlertTriangle, BookMarked, CheckCircle2, FileSearch, Layers, Link2 } from 'lucide-react';
import type { BlueprintReport, ExamItemAudit } from '../../types/examAudit';
import { MathText } from '../MathText';

interface BlueprintAnalysisTabProps {
  report: BlueprintReport | null;
  audits: ExamItemAudit[];
  onJumpToPage: (pageNumber: number, itemNumber: string) => void;
}

export function BlueprintAnalysisTab({
  report,
  audits,
  onJumpToPage,
}: BlueprintAnalysisTabProps) {
  const unitCaptionId = useId();

  if (!report) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
        이원목적분류표 및 성취기준 정합성 분석 결과가 아직 생성되지 않았습니다.
      </div>
    );
  }

  const { difficultyDistribution: dist } = report;
  const totalDiffPoints = Math.max(dist.highPoints + dist.mediumPoints + dist.lowPoints, 1);
  const highPct = Math.round((dist.highPoints / totalDiffPoints) * 1000) / 10;
  const mediumPct = Math.round((dist.mediumPoints / totalDiffPoints) * 1000) / 10;
  const lowPct = Math.round((dist.lowPoints / totalDiffPoints) * 1000) / 10;

  const findPage = (itemNumber: string) =>
    audits.find((a) => a.itemNumber === itemNumber)?.pageNumber ?? 1;

  return (
    <div className="space-y-4">
      {/* 종합 정합성 소견 */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">교육과정·성취기준 종합 검토 소견</h3>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-bold tabular-nums ${
              report.curriculumComplianceScore >= 85
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : report.curriculumComplianceScore >= 70
                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            정합도 {report.curriculumComplianceScore} / 100
          </span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">{report.overallComment}</p>
      </section>

      {/* 난이도(상/중/하) 및 배점 균형 */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 mb-3">
          <Layers className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-slate-900">난이도 및 배점 균형 분석</h3>
        </div>

        {/* 누적 비율 막대 */}
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 flex">
          <div
            className="bg-rose-600 h-full"
            style={{ width: `${highPct}%` }}
            title={`상 ${highPct}%`}
          />
          <div
            className="bg-[#1E3A5F] h-full"
            style={{ width: `${mediumPct}%` }}
            title={`중 ${mediumPct}%`}
          />
          <div
            className="bg-emerald-600 h-full"
            style={{ width: `${lowPct}%` }}
            title={`하 ${lowPct}%`}
          />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <div className="flex items-center gap-1.5 font-semibold text-rose-700">
              <span className="h-2 w-2 rounded-full bg-rose-600" />상 (고난도)
            </div>
            <div className="mt-1 font-bold tabular-nums text-slate-900">
              {dist.highCount}문항 · {dist.highPoints.toFixed(1)}점 ({highPct}%)
            </div>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <div className="flex items-center gap-1.5 font-semibold text-[#1E3A5F]">
              <span className="h-2 w-2 rounded-full bg-[#1E3A5F]" />중 (표준)
            </div>
            <div className="mt-1 font-bold tabular-nums text-slate-900">
              {dist.mediumCount}문항 · {dist.mediumPoints.toFixed(1)}점 ({mediumPct}%)
            </div>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />하 (기초)
            </div>
            <div className="mt-1 font-bold tabular-nums text-slate-900">
              {dist.lowCount}문항 · {dist.lowPoints.toFixed(1)}점 ({lowPct}%)
            </div>
          </div>
        </div>

        {report.difficultyBalanceComment && (
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            {report.difficultyBalanceComment}
          </p>
        )}
      </section>

      {/* 교육과정 이탈(선행 출제) 경고 문항 */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 mb-3">
          {report.outOfScopeAlerts.length > 0 ? (
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          )}
          <h3 className="text-sm font-bold text-slate-900">
            교육과정 이탈(선행 개념 포함) 점검 ({report.outOfScopeAlerts.length}건)
          </h3>
        </div>

        {report.outOfScopeAlerts.length === 0 ? (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
            해당 학년 교육과정 성취기준을 이탈하거나 선행 개념을 포함한 문항이 발견되지 않았습니다.
          </p>
        ) : (
          <ul className="space-y-2">
            {report.outOfScopeAlerts.map((alert, idx) => {
              const pageNum = findPage(alert.itemNumber);
              return (
                <li
                  key={`${alert.itemNumber}-${idx}`}
                  className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs leading-relaxed text-amber-950"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">{alert.itemNumber}번 문항 — 교육과정 범위 이탈 의심</span>
                    <button
                      type="button"
                      onClick={() => onJumpToPage(pageNum, alert.itemNumber)}
                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-50"
                    >
                      <FileSearch className="h-3 w-3" aria-hidden="true" />
                      <span>{pageNum}쪽 확인</span>
                    </button>
                  </div>
                  <p className="mt-1">{alert.reason}</p>
                  <p className="mt-1 text-slate-700">
                    <strong className="font-semibold text-slate-900">권고 조치: </strong>
                    {alert.suggestion}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 시험지 내 문항 간 단서 누설(Clueing) 교차 점검 */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 mb-3">
          <Link2 className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-slate-900">
            문항 간 단서 누설(Clueing) 교차 점검 ({report.clueingAlerts?.length ?? 0}건)
          </h3>
        </div>

        {!report.clueingAlerts || report.clueingAlerts.length === 0 ? (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
            앞뒤 문항의 지문이나 보기가 다른 문항의 정답 힌트를 노출하는 단서 누설 오류가 발견되지 않았습니다.
          </p>
        ) : (
          <ul className="space-y-2">
            {report.clueingAlerts.map((clue, idx) => {
              const srcPage = findPage(clue.sourceItemNumber);
              const tgtPage = findPage(clue.targetItemNumber);
              return (
                <li
                  key={`${clue.sourceItemNumber}-${clue.targetItemNumber}-${idx}`}
                  data-testid={`clueing-alert-${clue.sourceItemNumber}-${clue.targetItemNumber}`}
                  className={`rounded-lg border p-3 text-xs leading-relaxed ${
                    clue.severity === 'CRITICAL'
                      ? 'border-red-200 bg-red-50/60 text-red-950'
                      : 'border-amber-200 bg-amber-50/60 text-amber-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      {clue.sourceItemNumber}번 → {clue.targetItemNumber}번 단서 노출 의심
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onJumpToPage(srcPage, clue.sourceItemNumber)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <FileSearch className="h-3 w-3" aria-hidden="true" />
                        <span>{clue.sourceItemNumber}번 ({srcPage}쪽)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onJumpToPage(tgtPage, clue.targetItemNumber)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <FileSearch className="h-3 w-3" aria-hidden="true" />
                        <span>{clue.targetItemNumber}번 ({tgtPage}쪽)</span>
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5">
                    <MathText text={clue.leakedConcept} />
                  </p>
                  <p className="mt-1 text-slate-700">
                    <strong className="font-semibold text-slate-900">권고 조치: </strong>
                    <MathText text={clue.suggestion} />
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 단원/성취기준별 배점 비중 표 */}
      {report.unitSummaries.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-slate-900">단원·성취기준별 배점 비중</h3>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={unitCaptionId}
            className="eg-table-wrapper"
          >
            <table className="eg-table">
              <caption id={unitCaptionId} className="sr-only">
                단원 및 성취기준별 문항 수와 배점 비중 표
              </caption>
              <thead>
                <tr>
                  <th scope="col">단원 / 영역</th>
                  <th scope="col">성취기준</th>
                  <th scope="col">포함 문항</th>
                  <th scope="col">배점(비중)</th>
                  <th scope="col">상/중/하</th>
                </tr>
              </thead>
              <tbody>
                {report.unitSummaries.map((unit, idx) => (
                  <tr key={`${unit.unitName}-${idx}`}>
                    <th scope="row" className="text-slate-900">
                      {unit.unitName}
                    </th>
                    <td data-label="성취기준" className="font-mono text-xs text-slate-600">
                      {unit.standardCode || '-'}
                    </td>
                    <td data-label="포함 문항" className="text-xs text-slate-700">
                      {unit.itemNumbers.join(', ')}
                    </td>
                    <td data-label="배점(비중)" className="tabular-nums whitespace-nowrap font-semibold text-slate-900">
                      {unit.totalPoints.toFixed(1)}점 ({unit.pointSharePercent.toFixed(1)}%)
                    </td>
                    <td data-label="상/중/하" className="tabular-nums whitespace-nowrap text-xs text-slate-700">
                      상 {unit.difficultyBreakdown.high} / 중 {unit.difficultyBreakdown.medium} / 하{' '}
                      {unit.difficultyBreakdown.low}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 누락된 성취기준 */}
      {report.missingStandards.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900 mb-2">
            미출제 성취기준 ({report.missingStandards.length}건)
          </h3>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
            {report.missingStandards.map((std, idx) => (
              <li key={idx}>{std}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
