import { AlertTriangle, CheckCircle2, ClipboardCheck, FileSearch, Users } from 'lucide-react';
import type { ExamItemAudit, RubricAuditReport } from '../../types/examAudit';
import { MathText } from '../MathText';

interface RubricAuditTabProps {
  report: RubricAuditReport | null | undefined;
  audits: ExamItemAudit[];
  onJumpToPage: (pageNumber: number, itemNumber: string) => void;
}

const RISK_BADGE: Record<'HIGH' | 'MEDIUM' | 'LOW', { label: string; cls: string }> = {
  HIGH: { label: '채점 편차 위험 높음', cls: 'bg-red-50 text-red-800 border-red-200' },
  MEDIUM: { label: '부분 보완 필요', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  LOW: { label: '채점 기준 양호', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};

export function RubricAuditTab({ report, audits, onJumpToPage }: RubricAuditTabProps) {
  if (!report || report.itemAudits.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-8 text-center space-y-2">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 text-[#1E3A5F]">
          <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-slate-800">
          서술형·논술형 채점기준표 감사 결과가 아직 없습니다.
        </p>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          원안지에 서술형 문항이 포함되거나 설정 패널에서 채점기준표(루브릭)를 입력하고 검토를 실행하면,
          채점자 간 편차 위험과 가상 학생 답안 3종 모의 채점 시뮬레이션이 자동 생성됩니다.
        </p>
      </div>
    );
  }

  const findPage = (itemNumber: string) =>
    audits.find((a) => a.itemNumber === itemNumber)?.pageNumber ?? 1;

  return (
    <div className="space-y-4">
      {/* 채점기준표 총평 */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">서술형 채점기준표 공정성·신뢰도 감사</h3>
          </div>
          <span
            data-testid="rubric-reliability-score"
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-0.5 text-xs font-bold tabular-nums ${
              report.interRaterReliabilityScore >= 85
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : report.interRaterReliabilityScore >= 70
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            채점자 간 신뢰도 {report.interRaterReliabilityScore} / 100
          </span>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-700">
          <MathText text={report.overallSummary} />
        </p>
      </section>

      {/* 서술형 문항별 루브릭 감사 & 가상 학생 답안 3종 시뮬레이션 */}
      <div className="space-y-4">
        {report.itemAudits.map((item) => {
          const risk = RISK_BADGE[item.ambiguityRisk];
          const pageNum = findPage(item.itemNumber);

          return (
            <article
              key={item.itemNumber}
              data-testid={`rubric-card-${item.itemNumber}`}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden"
            >
              {/* 헤더 */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{item.itemNumber}</span>
                  <span className="text-xs text-slate-500 tabular-nums">만점 {item.maxPoints}점</span>
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-bold ${risk.cls}`}>
                    {risk.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      item.pointsBreakdownValid
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-red-50 text-red-800'
                    }`}
                  >
                    {item.pointsBreakdownValid ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    )}
                    {item.pointsBreakdownValid ? '부분점수 합계 일치' : '부분점수 합계 오류'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onJumpToPage(pageNum, item.itemNumber)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileSearch className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>{pageNum}쪽 확인</span>
                </button>
              </div>

              <div className="p-4 space-y-3.5 text-xs">
                {/* 지적 사항 & 보완 제안 */}
                {item.findings.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-1.5 text-amber-950">
                    <div className="font-semibold">채점 논란·편차 유발 요소</div>
                    <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                      {item.findings.map((f, idx) => (
                        <li key={idx}>
                          <MathText text={f} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {item.suggestedRubricFix && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 text-slate-800 leading-relaxed">
                    <strong className="font-semibold text-slate-900">권장 루브릭 보완안: </strong>
                    <MathText text={item.suggestedRubricFix} />
                  </div>
                )}

                {/* 가상 학생 답안 3종 모의 채점 */}
                {item.simulatedResponses.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <Users className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
                      <span>가상 학생 답안 3종 모의 채점 시뮬레이션</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {item.simulatedResponses.map((sim, sIdx) => {
                        const isBoundary = sim.persona === '부분점수 경계 답안';
                        return (
                          <div
                            key={sIdx}
                            className={`rounded-lg border p-3 space-y-1.5 ${
                              isBoundary
                                ? 'border-amber-300 bg-amber-50/40'
                                : sim.persona === '모범 답안'
                                  ? 'border-emerald-200 bg-emerald-50/30'
                                  : 'border-slate-200 bg-slate-50/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-slate-900">{sim.persona}</span>
                              <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-800">
                                {sim.awardedPointsRange}
                              </span>
                            </div>
                            <p className="text-[11.5px] leading-relaxed text-slate-700">
                              <MathText text={sim.sampleAnswer} />
                            </p>
                            <p className="pt-1 border-t border-slate-200/70 text-[11px] leading-snug text-slate-600">
                              <MathText text={sim.ambiguityNote} />
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
