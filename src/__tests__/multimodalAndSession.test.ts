import JSZip from 'jszip';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoAuditResult } from '../data/sampleAuditDemo';
import { buildStage2MultimodalInput } from '../services/gemini/stage2PromptBuilder';
import { buildAuditReportHwpx } from '../services/hwpx/auditHwpxBuilder';
import {
  clearAllLocalSessions,
  deleteLocalSessionById,
  listLocalSessions,
  loadLocalSessionById,
  parseSessionFromJson,
  saveSessionToLocalBrowser,
  serializeSessionToJson,
} from '../services/storage/sessionStorageService';
import type { ParsedExamItem } from '../types/examAudit';

const TEXT_ONLY_ITEM: ParsedExamItem = {
  itemNumber: '1',
  pageNumber: 1,
  itemType: '객관식',
  points: 5,
  stem: '2 + 2 = ?',
  choices: [],
  conditions: '',
  figureDescription: '',
  hasVisualElement: false,
};

const VISUAL_ITEM_P2: ParsedExamItem = {
  itemNumber: '8',
  pageNumber: 2,
  itemType: '객관식',
  points: 5,
  stem: '그림의 함수 그래프에서 최댓값은?',
  choices: [],
  conditions: '',
  figureDescription: '사인함수 그래프',
  hasVisualElement: true,
};

describe('Stage 2 도표·그림 멀티모달 입력 구성 (buildStage2MultimodalInput)', () => {
  it('도표·그림이 없는 배치는 텍스트 프롬프트만 생성한다', () => {
    const res = buildStage2MultimodalInput(
      [TEXT_ONLY_ITEM],
      { subject: '수학Ⅰ', grade: '고2' },
      { 1: 'BASE64_PAGE_1' }
    );
    expect(typeof res.input).toBe('string');
    expect(res.attachedPages).toEqual([]);
  });

  it('hasVisualElement=true 문항이 있으면 해당 페이지 마스킹 이미지를 중복 없이 멀티모달 첨부한다', () => {
    const anotherVisualP2: ParsedExamItem = { ...VISUAL_ITEM_P2, itemNumber: '9' };
    const res = buildStage2MultimodalInput(
      [TEXT_ONLY_ITEM, VISUAL_ITEM_P2, anotherVisualP2],
      { subject: '수학Ⅰ', grade: '고2' },
      { 1: 'B64_P1', 2: 'B64_P2_MASKED' }
    );

    expect(res.attachedPages).toEqual([2]);
    expect(Array.isArray(res.input)).toBe(true);
    const blocks = res.input as Array<Record<string, unknown>>;
    const imageBlocks = blocks.filter((b) => b.type === 'image');
    expect(imageBlocks).toHaveLength(1);
    expect(imageBlocks[0]).toEqual({
      type: 'image',
      data: 'B64_P2_MASKED',
      mime_type: 'image/jpeg',
    });
  });

  it('단일 문항 정밀 재검산(forceAttachPageImages)은 추가 확인 요청과 해당 페이지 이미지를 포함한다', () => {
    const res = buildStage2MultimodalInput(
      [TEXT_ONLY_ITEM],
      { subject: '수학Ⅰ', grade: '고2' },
      { 1: 'B64_P1_MASKED' },
      {
        forceAttachPageImages: true,
        customInstruction: '단서 조건 x > 0 누락 여부를 집중 점검해줘',
      }
    );

    expect(res.attachedPages).toEqual([1]);
    expect(Array.isArray(res.input)).toBe(true);
    const firstText = String((res.input as Array<{ text?: string }>)[0]?.text ?? '');
    expect(firstText).toContain('단서 조건 x > 0 누락 여부를 집중 점검해줘');
  });

  it('수동 크롭 도표(croppedRoiBase64)가 전달되면 고해상도 ROI 이미지를 최우선 블록으로 첨부한다', () => {
    const res = buildStage2MultimodalInput(
      [VISUAL_ITEM_P2],
      { subject: '수학Ⅰ', grade: '고2' },
      { 2: 'B64_FULL_PAGE_2' },
      { croppedRoiBase64: 'B64_CROPPED_GRAPH_ROI' }
    );

    expect(res.hasCroppedRoi).toBe(true);
    const blocks = res.input as Array<{ type: string; data?: string }>;
    const images = blocks.filter((b) => b.type === 'image');
    expect(images).toHaveLength(2);
    expect(images[0].data).toBe('B64_CROPPED_GRAPH_ROI');
    expect(images[1].data).toBe('B64_FULL_PAGE_2');
  });
});

describe('sessionStorageService (검토 세션 저장·복원 및 보안)', () => {
  beforeEach(() => {
    clearAllLocalSessions();
  });

  it('세션 JSON 직렬화 및 복원 시 수정 메모·완료 상태·도표 검산 플래그를 보존하고 API 키를 포함하지 않는다', () => {
    const demo = createDemoAuditResult();
    demo.audits[0].resolved = true;
    demo.audits[0].teacherNote = '보기 ④를 log_2 48로 수정 완료';

    const json = serializeSessionToJson(demo);
    expect(json).not.toContain('apiKey');
    expect(json).not.toContain('AIza');

    const restored = parseSessionFromJson(json);
    expect(restored.examTitle).toBe(demo.examTitle);
    expect(restored.audits[0].resolved).toBe(true);
    expect(restored.audits[0].teacherNote).toBe('보기 ④를 log_2 48로 수정 완료');
    expect(restored.visualVerifiedPages).toEqual([3]);
  });

  it('손상되거나 스키마가 다른 JSON 파일 복원 시 명확한 오류를 던진다', () => {
    expect(() => parseSessionFromJson('{not-json')).toThrow('올바른 JSON 형식이 아닙니다');
    expect(() => parseSessionFromJson(JSON.stringify({ app: 'other', schemaVersion: 1 }))).toThrow(
      'ExamGuard 검토 세션 형식이 올바르지 않거나'
    );
  });

  it('브라우저 localStorage 저장·목록·불러오기·개별삭제·전체삭제가 정상 동작한다', () => {
    const demo = createDemoAuditResult();
    const meta = saveSessionToLocalBrowser(demo);

    expect(listLocalSessions()).toHaveLength(1);
    expect(listLocalSessions()[0].id).toBe(meta.id);

    const loaded = loadLocalSessionById(meta.id);
    expect(loaded?.examTitle).toBe(demo.examTitle);

    deleteLocalSessionById(meta.id);
    expect(listLocalSessions()).toHaveLength(0);

    saveSessionToLocalBrowser(demo);
    saveSessionToLocalBrowser({ ...demo, examTitle: '2차 모의고사' });
    expect(listLocalSessions()).toHaveLength(2);
    clearAllLocalSessions();
    expect(listLocalSessions()).toHaveLength(0);
  });

  it('교사 수정 메모(teacherNote)가 .hwpx 검토 의견서 XML에 안전하게 반영된다', async () => {
    const demo = createDemoAuditResult();
    demo.audits[0].teacherNote = '2차 원안 <보기④> 수정 & 확인 완료';

    const hwpxBytes = await buildAuditReportHwpx(demo);
    const zip = await JSZip.loadAsync(hwpxBytes);
    const sectionXml = await zip.file('Contents/section0.xml')!.async('string');

    expect(sectionXml).toContain('[검토 교사 메모] 2차 원안 &lt;보기④&gt; 수정 &amp; 확인 완료');
  });
});
