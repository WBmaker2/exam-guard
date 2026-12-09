import type { AuditSessionResult, AuditSeverity, SessionDiffReport } from '../../types/examAudit';
import { MathText } from '../MathText';

interface OfficialPrintReportProps {
  result: AuditSessionResult;
  diffReport: SessionDiffReport | null;
}

function severityKo(sev: AuditSeverity): string {
  switch (sev) {
    case 'CRITICAL':
      return '치명';
    case 'WARNING':
      return '주의';
    case 'INFO':
      return '참고';
    default:
      return '정상';
  }
}

/**
 * 한컴 한글 없이도 브라우저 [A4 인쇄] / PDF 저장으로 즉시 학업성적관리 결재 첨부가 가능한
 * 공문서 양식 전용 인쇄 뷰 (화면에서는 숨기고 @media print에서만 표시).
 */
export function OfficialPrintReport({ result, diffReport }: OfficialPrintReportProps) {
  const { metaVerification, audits, blueprintReport } = result;
  const criticalCount = audits.filter((a) => a.severity === 'CRITICAL').length;
  const warningCount = audits.filter((a) => a.severity === 'WARNING').length;
  const infoCount = audits.filter((a) => a.severity === 'INFO').length;
  const passCount = audits.filter((a) => a.severity === 'PASS').length;

  const priorityAudits = audits
    .filter((a) => a.severity !== 'PASS')
    .sort((a, b) => {
      const rank: Record<AuditSeverity, number> = { CRITICAL: 3, WARNING: 2, INFO: 1, PASS: 0 };
      const d = rank[b.severity] - rank[a.severity];
      return d !== 0 ? d : a.itemNumber.localeCompare(b.itemNumber, 'ko', { numeric: true });
    });

  return (
    <article
      aria-label="A4 공문 인쇄용 출제 검토 의견서"
      className="official-print-report hidden print:block text-black bg-white"
    >
      {/* 공문 제목 */}
      <header className="text-center border-b-2 border-slate-900 pb-3 mb-4">
        <h1 className="text-xl font-bold tracking-tight">지필평가 출제 원안지 사전 검토 의견서</h1>
        <p className="mt-1 text-xs text-slate-600">
          ExamGuard 정밀 출제 검토 보고서 (교차 검토 및 학업성적관리 결재 첨부용)
        </p>
      </header>

      {/* 1. 기본 정보 및 문항·배점 통계 */}
      <section className="mb-5">
        <h2 className="text-sm font-bold mb-2">1. 검토 개요 및 배점·문항 통계</h2>
        <table className="w-full border-collapse text-xs">
          <tbody>
            <tr>
              <th className="w-[18%] border border-slate-500 bg-slate-100 px-2 py-1.5 text-center font-semibold">
                시험명
              </th>
              <td className="w-[32%] border border-slate-500 px-2 py-1.5">{result.examTitle}</td>
              <th className="w-[18%] border border-slate-500 bg-slate-100 px-2 py-1.5 text-center font-semibold">
                교과 / 학년
              </th>
              <td className="w-[32%] border border-slate-500 px-2 py-1.5">
                {result.subject} / {result.grade}
              </td>
            </tr>
            <tr>
              <th className="border border-slate-500 bg-slate-100 px-2 py-1.5 text-center font-semibold">
                총 문항 수
              </th>
              <td className="border border-slate-500 px-2 py-1.5 tabular-nums">
                총 {metaVerification.totalItems}문항 (객관식 {metaVerification.objectiveCount} / 서답형{' '}
                {metaVerification.subjectiveCount})
              </td>
              <th className="border border-slate-500 bg-slate-100 px-2 py-1.5 text-center font-semibold">
                배점 합계 검증
              </th>
              <td className="border border-slate-500 px-2 py-1.5 tabular-nums font-semibold">
                {metaVerification.totalPoints.toFixed(1)}점 (
                {metaVerification.isTotalExactly100 ? '100점 일치' : '불일치 — 수정 필요'})
              </td>
            </tr>
            <tr>
              <th className="border border-slate-500 bg-slate-100 px-2 py-1.5 text-center font-semibold">
                이슈 진단 현황
              </th>
              <td className="border border-slate-500 px-2 py-1.5 tabular-nums">
                치명 {criticalCount}건 · 주의 {warningCount}건 · 참고 {infoCount}건 · 정상 {passCount}건
              </td>
              <th className="border border-slate-500 bg-slate-100 px-2 py-1.5 text-center font-semibold">
                검토 일시 / 모델
              </th>
              <td className="border border-slate-500 px-2 py-1.5 text-[11px]">
                {new Date(result.auditedAt).toLocaleString('ko-KR')} ({result.modelUsed})
              </td>
            </tr>
          </tbody>
        </table>

        {metaVerification.issues.length > 0 && (
          <div className="mt-2 border border-slate-400 p-2 text-xs">
            <div className="font-bold mb-1">결정론적 구조·배점 검산 지적 사항:</div>
            <ul className="list-disc pl-4 space-y-0.5">
              {metaVerification.issues.map((iss, idx) => (
                <li key={idx}>
                  [{iss.severity}] {iss.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 2. 치명·주의 이슈 우선 수정 권고표 */}
      <section className="mb-5">
        <h2 className="text-sm font-bold mb-2">2. 치명·주의 이슈 우선 수정 권고표</h2>
        <table className="w-full border-collapse text-[11.5px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="w-[10%] border border-slate-500 px-1.5 py-1.5 text-center">문항</th>
              <th className="w-[10%] border border-slate-500 px-1.5 py-1.5 text-center">심각도</th>
              <th className="w-[16%] border border-slate-500 px-1.5 py-1.5 text-center">
                출제자 vs 검산
              </th>
              <th className="w-[32%] border border-slate-500 px-2 py-1.5 text-left">지적 사항</th>
              <th className="w-[32%] border border-slate-500 px-2 py-1.5 text-left">
                수정 제안 및 교사 메모
              </th>
            </tr>
          </thead>
          <tbody>
            {priorityAudits.length === 0 ? (
              <tr>
                <td colSpan={5} className="border border-slate-500 px-2 py-3 text-center">
                  치명·주의·참고 등급의 결함이 발견되지 않았습니다.
                </td>
              </tr>
            ) : (
              priorityAudits.map((item) => (
                <tr key={item.itemNumber} className="print-avoid-break">
                  <td className="border border-slate-500 px-1.5 py-1.5 text-center tabular-nums font-semibold">
                    {item.itemNumber}번
                    <div className="text-[10px] font-normal">({item.points}점)</div>
                  </td>
                  <td className="border border-slate-500 px-1.5 py-1.5 text-center font-bold">
                    {severityKo(item.severity)}
                    {item.resolved ? <div className="text-[10px] font-normal">[수정완료]</div> : null}
                  </td>
                  <td className="border border-slate-500 px-1.5 py-1.5 text-[11px] tabular-nums">
                    <div>출제자: {item.teacherAnswer || '미입력'}</div>
                    <div>
                      AI검산: {item.aiDerivedAnswers.length > 0 ? item.aiDerivedAnswers.join(', ') : '없음'}
                    </div>
                  </td>
                  <td className="border border-slate-500 px-2 py-1.5 leading-snug">
                    {item.issues.map((iss, i) => (
                      <div key={i} className="mb-1 last:mb-0">
                        <strong>[{iss.category}]</strong> <MathText text={iss.description} />
                      </div>
                    ))}
                  </td>
                  <td className="border border-slate-500 px-2 py-1.5 leading-snug">
                    {item.issues.map((iss, i) => (
                      <div key={i} className="mb-1 last:mb-0">
                        <MathText text={iss.suggestedFix} />
                      </div>
                    ))}
                    {item.teacherNote?.trim() && (
                      <div className="mt-1 pt-1 border-t border-slate-300 font-medium">
                        [교사 메모] {item.teacherNote}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* 3. 이원목적분류표 및 성취기준 정합성 요약 */}
      {blueprintReport && (
        <section className="mb-5 print-avoid-break">
          <h2 className="text-sm font-bold mb-2">3. 이원목적분류표 및 성취기준 정합성 요약</h2>
          <div className="border border-slate-500 p-2.5 text-xs space-y-1.5 leading-relaxed">
            <div>
              <strong>교육과정 정합도:</strong> {blueprintReport.curriculumComplianceScore} / 100점 ·{' '}
              <strong>난이도 분포:</strong> 상 {blueprintReport.difficultyDistribution.highCount}문항(
              {blueprintReport.difficultyDistribution.highPoints}점) / 중{' '}
              {blueprintReport.difficultyDistribution.mediumCount}문항(
              {blueprintReport.difficultyDistribution.mediumPoints}점) / 하{' '}
              {blueprintReport.difficultyDistribution.lowCount}문항(
              {blueprintReport.difficultyDistribution.lowPoints}점)
            </div>
            <div>
              <strong>종합 검토 소견:</strong> {blueprintReport.overallComment}
            </div>
            {blueprintReport.outOfScopeAlerts.length > 0 && (
              <div>
                <strong>교육과정 이탈 주의:</strong>{' '}
                {blueprintReport.outOfScopeAlerts
                  .map((a) => `${a.itemNumber}번(${a.reason})`)
                  .join(' / ')}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 선택: 1차 ↔ 2차 비교 요약 */}
      {diffReport && (
        <section className="mb-5 print-avoid-break">
          <h2 className="text-sm font-bold mb-2">4. 1차 ↔ 2차 원안지 수정 반영 비교 요약</h2>
          <div className="border border-slate-500 p-2.5 text-xs">
            기준선({diffReport.baselineTitle}) 대비:{' '}
            <strong>해결됨 {diffReport.summary.resolvedCount}건</strong> ·{' '}
            <strong>미해결 잔존 {diffReport.summary.persistingCount}건</strong> ·{' '}
            <strong>신규 발생/악화 {diffReport.summary.newIssueCount + diffReport.summary.regressedCount}건</strong> ·{' '}
            배점 총합 {diffReport.summary.scoreBefore.toFixed(1)}점 → {diffReport.summary.scoreAfter.toFixed(1)}점
          </div>
        </section>
      )}

      {/* 결재 서명란 */}
      <section className="print-avoid-break mt-6">
        <h2 className="text-sm font-bold mb-2">
          {diffReport ? '5.' : '4.'} 교차 검토 확인 및 학업성적관리 결재란
        </h2>
        <table className="w-full border-collapse text-xs text-center">
          <thead>
            <tr className="bg-slate-100">
              <th className="w-1/4 border border-slate-500 py-1.5">출제 교사</th>
              <th className="w-1/4 border border-slate-500 py-1.5">교차 검토 교사</th>
              <th className="w-1/4 border border-slate-500 py-1.5">교과 부장</th>
              <th className="w-1/4 border border-slate-500 py-1.5">학업성적관리 담당</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-500 py-5">{result.authorName || '            '} (인)</td>
              <td className="border border-slate-500 py-5">{result.reviewerName || '            '} (인)</td>
              <td className="border border-slate-500 py-5">            (인)</td>
              <td className="border border-slate-500 py-5">            (인)</td>
            </tr>
          </tbody>
        </table>
      </section>
    </article>
  );
}
