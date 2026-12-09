import type { AuditSessionResult, AuditSeverity } from '../../../types/examAudit';
import { escapeXml } from '../xmlEscape';

// A4 공문 본문 폭 = 59528 - 5669(좌) - 5669(우) = 48190 HWPUNIT
const CONTENT_WIDTH = 48190;

interface TableCellSpec {
  text: string;
  width: number;
  charPrId?: number;
  paraPrId?: number;
  borderFillId?: number;
}

function makeParagraph(text: string, charPrId = 0, paraPrId = 0): string {
  const lines = text.split(/\r?\n/);
  return lines
    .map(
      (line) => `  <hp:p paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="${charPrId}">
      <hp:t>${escapeXml(line)}</hp:t>
    </hp:run>
  </hp:p>`
    )
    .join('\n');
}

function makeTable(
  id: number,
  rows: TableCellSpec[][]
): string {
  const rowCnt = rows.length;
  const colCnt = rows[0]?.length ?? 1;
  const totalWidth = rows[0]?.reduce((acc, cell) => acc + cell.width, 0) ?? CONTENT_WIDTH;

  const rowsXml = rows
    .map((cells, rowIdx) => {
      const cellsXml = cells
        .map((cell, colIdx) => {
          const charPrId = cell.charPrId ?? 0;
          const paraPrId = cell.paraPrId ?? 0;
          const borderFillId = cell.borderFillId ?? 2;
          const lines = cell.text.split(/\r?\n/);
          const cellParas = lines
            .map(
              (line) => `            <hp:p paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
              <hp:run charPrIDRef="${charPrId}">
                <hp:t>${escapeXml(line)}</hp:t>
              </hp:run>
            </hp:p>`
            )
            .join('\n');

          return `        <hp:tc name="" header="${rowIdx === 0 ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${borderFillId}">
          <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">
${cellParas}
          </hp:subList>
          <hp:cellAddr colAddr="${colIdx}" rowAddr="${rowIdx}"/>
          <hp:cellSpan colSpan="1" rowSpan="1"/>
          <hp:cellSz width="${cell.width}" height="1800"/>
          <hp:cellMargin left="283" right="283" top="170" bottom="170"/>
        </hp:tc>`;
        })
        .join('\n');

      return `      <hp:tr>\n${cellsXml}\n      </hp:tr>`;
    })
    .join('\n');

  return `  <hp:p paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:tbl id="${id}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="2" noAdjust="0">
        <hp:sz width="${totalWidth}" widthRelTo="ABSOLUTE" height="${rowCnt * 1800}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="140" bottom="240"/>
        <hp:inMargin left="283" right="283" top="170" bottom="170"/>
${rowsXml}
      </hp:tbl>
    </hp:run>
  </hp:p>`;
}

function severityLabel(severity: AuditSeverity): string {
  switch (severity) {
    case 'CRITICAL':
      return '치명(CRITICAL)';
    case 'WARNING':
      return '주의(WARNING)';
    case 'INFO':
      return '참고(INFO)';
    default:
      return '이상없음(PASS)';
  }
}

function severityCharPr(severity: AuditSeverity): number {
  if (severity === 'CRITICAL') return 4;
  if (severity === 'WARNING') return 5;
  return 0;
}

export function buildAuditSectionXml(result: AuditSessionResult): string {
  const { metaVerification, audits, blueprintReport } = result;

  const criticalCount = audits.filter((a) => a.severity === 'CRITICAL').length;
  const warningCount = audits.filter((a) => a.severity === 'WARNING').length;
  const infoCount = audits.filter((a) => a.severity === 'INFO').length;
  const passCount = audits.filter((a) => a.severity === 'PASS').length;

  const formattedDate = result.auditedAt
    ? new Date(result.auditedAt).toLocaleString('ko-KR')
    : new Date().toLocaleString('ko-KR');

  // 1) 검토 총평 및 배점·문항 통계 표
  const summaryRows: TableCellSpec[][] = [
    [
      { text: '시험명', width: 9638, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: result.examTitle || '지필평가 원안지', width: 14457, borderFillId: 2 },
      { text: '교과 / 학년', width: 9638, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: `${result.subject} / ${result.grade}`, width: 14457, borderFillId: 2 },
    ],
    [
      { text: '총 문항 수', width: 9638, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `총 ${metaVerification.totalItems}문항 (객관식 ${metaVerification.objectiveCount} / 서답형 ${metaVerification.subjectiveCount})`,
        width: 14457,
        borderFillId: 2,
      },
      { text: '배점 합계 검증', width: 9638, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `${metaVerification.totalPoints.toFixed(1)}점 (${metaVerification.isTotalExactly100 ? '100점 일치' : '불일치 — 수정 필요'})`,
        width: 14457,
        charPrId: metaVerification.isTotalExactly100 ? 0 : 4,
        borderFillId: metaVerification.isTotalExactly100 ? 2 : 4,
      },
    ],
    [
      { text: '이슈 진단 현황', width: 9638, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `치명 ${criticalCount}건 · 주의 ${warningCount}건 · 참고 ${infoCount}건 · 정상 ${passCount}건`,
        width: 14457,
        charPrId: criticalCount > 0 ? 4 : 0,
        borderFillId: 2,
      },
      { text: '검토 일시 / 모델', width: 9638, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: `${formattedDate}\n(${result.modelUsed})`, width: 14457, charPrId: 6, borderFillId: 2 },
    ],
  ];

  // 2) 치명·주의·참고 이슈 우선 수정 권고 표
  const priorityAudits = audits
    .filter((a) => a.severity !== 'PASS')
    .sort((a, b) => {
      const rank = { CRITICAL: 3, WARNING: 2, INFO: 1, PASS: 0 };
      return rank[b.severity] - rank[a.severity];
    });

  const issueCols = [5200, 6200, 8600, 14590, 13600]; // 합계 = 48190
  const issueRows: TableCellSpec[][] = [
    [
      { text: '문항번호', width: issueCols[0], charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '심각도', width: issueCols[1], charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '출제자 정답 vs 검산 결과', width: issueCols[2], charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '지적 사항', width: issueCols[3], charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '수정 제안', width: issueCols[4], charPrId: 3, paraPrId: 1, borderFillId: 3 },
    ],
  ];

  if (priorityAudits.length === 0) {
    issueRows.push([
      { text: '-', width: issueCols[0], paraPrId: 1 },
      { text: '이상없음', width: issueCols[1], paraPrId: 1 },
      { text: '전 문항 일치', width: issueCols[2], paraPrId: 1 },
      { text: '치명·주의·참고 등급의 결함이 발견되지 않았습니다.', width: issueCols[3] },
      { text: '최종 원안지 인쇄 및 학업성적관리 절차 진행 가능', width: issueCols[4] },
    ]);
  } else {
    for (const item of priorityAudits) {
      const answerCompare = `출제자: ${item.teacherAnswer || '미입력'}\nAI검산: ${
        item.aiDerivedAnswers.length > 0 ? item.aiDerivedAnswers.join(', ') : '정답 없음'
      }`;
      const issueDescriptions =
        item.issues.length > 0
          ? item.issues.map((iss, idx) => `${idx + 1}. [${iss.category}] ${iss.description}`).join('\n')
          : '세부 지적 사항을 확인해 주십시오.';
      const baseFixes =
        item.issues.length > 0
          ? item.issues
              .map((iss, idx) => `${idx + 1}. ${iss.suggestedFix || '문항 재검토 필요'}`)
              .join('\n')
          : '수동 재검토 권장';
      const fixSuggestions = item.teacherNote?.trim()
        ? `${baseFixes}\n[검토 교사 메모] ${item.teacherNote.trim()}`
        : baseFixes;

      issueRows.push([
        {
          text: `${item.itemNumber}번\n(${item.points}점)`,
          width: issueCols[0],
          paraPrId: 1,
          borderFillId: item.severity === 'CRITICAL' ? 4 : 2,
        },
        {
          text: severityLabel(item.severity) + (item.resolved ? '\n[수정완료]' : ''),
          width: issueCols[1],
          charPrId: severityCharPr(item.severity),
          paraPrId: 1,
          borderFillId: item.severity === 'CRITICAL' ? 4 : 2,
        },
        {
          text: answerCompare,
          width: issueCols[2],
          borderFillId: item.severity === 'CRITICAL' ? 4 : 2,
        },
        { text: issueDescriptions, width: issueCols[3] },
        { text: fixSuggestions, width: issueCols[4] },
      ]);
    }
  }

  // 3) 메타 구조 검산 경고 문자열
  const metaLines =
    metaVerification.issues.length > 0
      ? metaVerification.issues.map((m, idx) => `${idx + 1}. [${m.severity}] ${m.message}`).join('\n')
      : '배점 합계(100.0점), 문항 번호 연속성 및 중복, 객관식 정답 분포에 구조적 이상이 없습니다.';

  // 4) 이원목적분류표·성취기준 정합성 요약
  const blueprintTextBlock = blueprintReport
    ? [
        `교육과정 정합도 점수: ${blueprintReport.curriculumComplianceScore}점 / 100점`,
        `종합 검토 소견: ${blueprintReport.overallComment}`,
        `난이도 균형 분석: ${blueprintReport.difficultyBalanceComment} (상 ${blueprintReport.difficultyDistribution.highCount}문항/${blueprintReport.difficultyDistribution.highPoints}점, 중 ${blueprintReport.difficultyDistribution.mediumCount}문항/${blueprintReport.difficultyDistribution.mediumPoints}점, 하 ${blueprintReport.difficultyDistribution.lowCount}문항/${blueprintReport.difficultyDistribution.lowPoints}점)`,
        blueprintReport.outOfScopeAlerts.length > 0
          ? `교육과정 이탈 주의 문항:\n${blueprintReport.outOfScopeAlerts
              .map((al) => `- ${al.itemNumber}번: ${al.reason} (개선: ${al.suggestion})`)
              .join('\n')}`
          : '교육과정 이탈(선행 개념 포함) 의심 문항이 발견되지 않았습니다.',
        blueprintReport.missingStandards.length > 0
          ? `누락된 성취기준: ${blueprintReport.missingStandards.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '이원목적분류표 분석 데이터가 포함되지 않았습니다.';

  // 5) 검토 교사 서명란 표
  const signWidth = Math.floor(CONTENT_WIDTH / 4);
  const signLastWidth = CONTENT_WIDTH - signWidth * 3;
  const signRows: TableCellSpec[][] = [
    [
      { text: '출제 교사', width: signWidth, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '교차 검토 교사', width: signWidth, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '교과 부장', width: signWidth, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '학업성적관리 담당', width: signLastWidth, charPrId: 3, paraPrId: 1, borderFillId: 3 },
    ],
    [
      { text: `${result.authorName || '                  '} (인)`, width: signWidth, paraPrId: 1 },
      { text: `${result.reviewerName || '                  '} (인)`, width: signWidth, paraPrId: 1 },
      { text: '                  (인)', width: signWidth, paraPrId: 1 },
      { text: '                  (인)', width: signLastWidth, paraPrId: 1 },
    ],
  ];

  // 첫 문단에 A4 용지 및 공문 여백(left/right=5669, top/bottom=4252 HWPUNIT) 정의
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
  <hp:p paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="1">
      <hp:secPr textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="0" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">
        <hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>
        <hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>
        <hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>
        <hp:pagePr landscape="WIDELY" width="59528" height="84186" gutterType="LEFT_ONLY">
          <hp:margin header="2835" footer="2835" gutter="0" left="5669" right="5669" top="4252" bottom="4252"/>
        </hp:pagePr>
      </hp:secPr>
      <hp:t>지필평가 출제 원안지 사전 검토 의견서</hp:t>
    </hp:run>
  </hp:p>
${makeParagraph('ExamGuard 정밀 출제 검토 보고서 (교차 검토 및 학업성적관리 결재 첨부용)', 6, 1)}
${makeParagraph('1. 검토 개요 및 문항·배점 통계', 2, 2)}
${makeTable(1001, summaryRows)}
${makeParagraph('구조 검산기 점검 결과:\n' + metaLines, 0, 0)}
${makeParagraph('2. 치명·주의 이슈 우선 수정 권고표', 2, 2)}
${makeTable(1002, issueRows)}
${makeParagraph('3. 이원목적분류표 및 성취기준 정합성 요약', 2, 2)}
${makeParagraph(blueprintTextBlock, 0, 0)}
${makeParagraph('4. 교차 검토 확인 및 결재 서명란', 2, 2)}
${makeTable(1003, signRows)}
</hs:sec>
`;
}
