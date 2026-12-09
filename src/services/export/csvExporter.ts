import type { AuditSessionResult } from '../../types/examAudit';

function csvCell(val: string | number | boolean | undefined | null): string {
  const str = val === null || val === undefined ? '' : String(val);
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildIssuesCsv(result: AuditSessionResult): string {
  const headers = [
    '문항번호',
    '페이지',
    '유형',
    '배점',
    '심각도',
    '출제자정답',
    'AI검산정답',
    '정답대조상태',
    '성취기준',
    '추정난이도',
    '도표이미지검산',
    '지적사항',
    '수정제안',
    '교사수정메모',
    '수정완료여부',
  ];

  const rows = result.audits.map((a) => {
    const issueText = a.issues.map((i) => `[${i.category}] ${i.description}`).join(' | ');
    const fixText = a.issues.map((i) => i.suggestedFix).join(' | ');
    return [
      a.itemNumber,
      a.pageNumber,
      a.itemType,
      a.points,
      a.severity,
      a.teacherAnswer || '미입력',
      a.aiDerivedAnswers.join(', ') || '없음',
      a.answerMatchStatus,
      a.curriculumAlignment?.matchedStandard ?? '',
      a.curriculumAlignment?.estimatedDifficulty ?? '',
      a.visualImageAttached ? '첨부검산' : '텍스트',
      issueText || '이상 없음',
      fixText,
      a.teacherNote ?? '',
      a.resolved ? '완료' : '미완료',
    ]
      .map(csvCell)
      .join(',');
  });

  // Excel 한글 깨짐 방지를 위한 UTF-8 BOM 추가
  return '\uFEFF' + [headers.map(csvCell).join(','), ...rows].join('\r\n');
}

export function downloadIssuesCsv(result: AuditSessionResult): void {
  const csv = buildIssuesCsv(result);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const safeTitle = (result.examTitle || '지필평가')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeTitle}_출제검토_이슈목록.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
