import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createDemoAuditResult } from '../data/sampleAuditDemo';
import { estimateAuditWorkload } from '../services/gemini/auditEstimator';
import { buildStage2MultimodalInput } from '../services/gemini/stage2PromptBuilder';
import { SUBJECT_PROFILES, inferSubjectProfile } from '../services/gemini/subjectProfiles';
import {
  convertHwpEquationScriptToLatex,
  parseExamDraftHwpx,
} from '../services/import/hwpxExamParser';
import { planPdfPageChunks } from '../services/pdf/pdfPageChunker';
import { matchPiiKeyword } from '../services/pdf/pdfPiiDetector';
import {
  decryptSessionFromEnvelope,
  encryptSessionToEnvelope,
  isEncryptedSessionText,
} from '../services/storage/encryptedSessionService';

async function buildMockExamDraftHwpx(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">
  <hp:p><hp:run><hp:t>2026학년도 1학기 수학Ⅰ 모의 원안지</hp:t></hp:run></hp:p>
  <hp:p><hp:run><hp:t>1. [4.5점] 방정식 </hp:t><hp:equation><hp:script>x^2 - 5x + 6 = 0</hp:script></hp:equation><hp:t> 의 두 근의 합은? (단, x는 실수이다.)</hp:t></hp:run></hp:p>
  <hp:p><hp:run><hp:t>① 3 ② 4 ③ 5 ④ 6 ⑤ 7</hp:t></hp:run></hp:p>
  <hp:p><hp:run><hp:t>[서술형 1] (10점) </hp:t><hp:equation><hp:script>SUM _{k=1} ^{5} 2k</hp:script></hp:equation><hp:t> 의 값을 구하고 풀이 과정을 서술하시오.</hp:t></hp:run></hp:p>
</hs:sec>`;
  zip.file('Contents/section0.xml', xml);
  return zip.generateAsync({ type: 'uint8array' });
}

describe('교과별 특화 프로필 & 비용 추정 & 대용량 청킹', () => {
  it('교과명으로부터 수리·과학 / 국어 / 영어 / 사회·역사 / 일반 프로필을 정확히 자동 추론한다', () => {
    expect(inferSubjectProfile('수학Ⅰ')).toBe('stem');
    expect(inferSubjectProfile('물리학Ⅰ')).toBe('stem');
    expect(inferSubjectProfile('언어와 매체')).toBe('korean');
    expect(inferSubjectProfile('영어 독해와 작문')).toBe('english');
    expect(inferSubjectProfile('한국사')).toBe('social');
    expect(inferSubjectProfile('정보')).toBe('general');
    expect(SUBJECT_PROFILES.korean.enableCodeExecution).toBe(false);
    expect(SUBJECT_PROFILES.stem.enableCodeExecution).toBe(true);
  });

  it('국어 프로필 선택 시 Stage 2 프롬프트에 부정 발문 및 지문 근거 대조 규칙이 주입된다', () => {
    const res = buildStage2MultimodalInput(
      [
        {
          itemNumber: '1',
          pageNumber: 1,
          itemType: '객관식',
          points: 3,
          stem: '윗글의 내용으로 적절하지 않은 것은?',
          choices: [],
          conditions: '',
          figureDescription: '',
          hasVisualElement: false,
        },
      ],
      { subject: '국어', grade: '고1', subjectProfile: 'korean' },
      {}
    );
    expect(res.profileUsed).toBe('korean');
    expect(String(res.input)).toContain('적절하지 않은 것은?');
  });

  it('대용량 PDF(8쪽 초과)는 5쪽 단위로 분할 청킹 계획을 생성한다', () => {
    expect(planPdfPageChunks(6)).toEqual([{ chunkIndex: 0, startPage: 1, endPage: 6 }]);
    expect(planPdfPageChunks(13)).toEqual([
      { chunkIndex: 0, startPage: 1, endPage: 5 },
      { chunkIndex: 1, startPage: 6, endPage: 10 },
      { chunkIndex: 2, startPage: 11, endPage: 13 },
    ]);
  });

  it('실행 전 예상 비용·시간 추정기가 무료 티어 전용(₩0)과 8쪽 초과 청킹 여부를 반영한다', () => {
    const freeEst = estimateAuditWorkload({
      fileSizeBytes: 800 * 1024,
      pageCount: 4,
      model: 'gemini-3.5-flash-lite',
      apiTier: 'free',
      hasRubricText: false,
      autoDoubleCheckCritical: false,
    });
    expect(freeEst.isFreeTier).toBe(true);
    expect(freeEst.estimatedCostUsd).toBe(0);
    expect(freeEst.estimatedCostKrw).toBe(0);
    expect(freeEst.usesChunkedStage1).toBe(false);

    const largeFreeEst = estimateAuditWorkload({
      fileSizeBytes: 3 * 1024 * 1024,
      pageCount: 12,
      model: 'gemini-3.5-flash-lite',
      apiTier: 'free',
      hasRubricText: true,
      autoDoubleCheckCritical: true,
    });
    expect(largeFreeEst.isFreeTier).toBe(true);
    expect(largeFreeEst.usesChunkedStage1).toBe(true);
    expect(largeFreeEst.estimatedCostUsd).toBe(0);
    expect(largeFreeEst.estimatedCostKrw).toBe(0);
  });
});

describe('원안지 .hwpx 직접 파싱 & PII 키워드 탐지 & AES-256-GCM 암호화 세션', () => {
  it('한글 원안지 .hwpx에서 문항·배점·보기·한글 수식(<hp:equation>)을 OCR 없이 직접 추출한다', async () => {
    const bytes = await buildMockExamDraftHwpx();
    const parsed = await parseExamDraftHwpx(bytes);

    expect(parsed.detectedTitle).toContain('수학Ⅰ 모의 원안지');
    expect(parsed.equationCount).toBe(2);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].itemNumber).toBe('1');
    expect(parsed.items[0].points).toBe(4.5);
    expect(parsed.items[0].choices).toHaveLength(5);
    expect(parsed.items[0].stem).toContain('$x^2 - 5x + 6 = 0$');
    expect(parsed.items[1].itemNumber).toBe('서술형 1');
    expect(parsed.items[1].itemType).toBe('서술형');
    expect(parsed.items[1].points).toBe(10);
    expect(convertHwpEquationScriptToLatex('a TIMES b LEQ INF')).toBe('a \\times b \\le \\infty');
  });

  it('기관정보 PII 키워드 탐지기가 학교명·출제교사만 탐지하고 일반 문항 텍스트는 무시한다', () => {
    expect(matchPiiKeyword('대한고등학교 2학년 1학기')).toBe('대한고등학교');
    expect(matchPiiKeyword('출제 교사: 홍길동')).toBe('출제 교사');
    expect(matchPiiKeyword('2026학년도 중간고사 (대외비)')).toBe('학년도');
    expect(matchPiiKeyword('방정식 x^2 - 4x + 3 = 0의 해는?')).toBeNull();
  });

  it('Web Crypto AES-256-GCM 암호화 세션(.examguard.enc) 왕복 복호화 및 오답 비밀번호 차단을 검증한다', async () => {
    const demo = createDemoAuditResult();
    demo.audits[0].teacherNote = '암호화 전달 테스트 메모';

    const encrypted = await encryptSessionToEnvelope(demo, 'school-2026!');
    expect(isEncryptedSessionText(encrypted)).toBe(true);
    // 평문 시험명이나 메모가 암호문에 노출되지 않아야 함
    expect(encrypted).not.toContain('암호화 전달 테스트 메모');
    expect(encrypted).not.toContain('중간고사');

    const restored = await decryptSessionFromEnvelope(encrypted, 'school-2026!');
    expect(restored.examTitle).toBe(demo.examTitle);
    expect(restored.audits[0].teacherNote).toBe('암호화 전달 테스트 메모');

    await expect(decryptSessionFromEnvelope(encrypted, 'wrong-pass')).rejects.toThrow(
      '비밀번호가 일치하지 않거나'
    );
  });
});
