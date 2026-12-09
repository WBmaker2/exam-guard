import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  parseBlueprintHwpx,
  parseStructuredBlueprintCsv,
} from '../services/import/blueprintHwpxParser';
import { verifyExamMetadata } from '../services/pdf/examMetaVerifier';
import type { ParsedExamItem } from '../types/examAudit';

async function createMockBlueprintHwpx(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
  const sectionXml = `<?xml version="1.0" encoding="UTF-8"?>
<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">
  <hp:p>
    <hp:run>
      <hp:tbl rowCnt="5" colCnt="6">
        <hp:tr>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>문항번호</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>정답</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>배점</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>단원</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>성취기준</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>난이도</hp:t></hp:run></hp:p></hp:subList></hp:tc>
        </hp:tr>
        <hp:tr>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>1번</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>②</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>4.5점</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>지수함수</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>[12수Ⅰ01-01]</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>하</hp:t></hp:run></hp:p></hp:subList></hp:tc>
        </hp:tr>
        <hp:tr>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>2</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>④</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>5.0</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>로그함수</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>[12수Ⅰ01-03]</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>상</hp:t></hp:run></hp:p></hp:subList></hp:tc>
        </hp:tr>
        <hp:tr>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>서술형 1</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>x=5</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>10.0</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>수열</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>[12수Ⅰ03-01]</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>중</hp:t></hp:run></hp:p></hp:subList></hp:tc>
        </hp:tr>
        <hp:tr>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>합계</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>-</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t>19.5</hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t></hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t></hp:t></hp:run></hp:p></hp:subList></hp:tc>
          <hp:tc><hp:subList><hp:p><hp:run><hp:t></hp:t></hp:run></hp:p></hp:subList></hp:tc>
        </hp:tr>
      </hp:tbl>
    </hp:run>
  </hp:p>
</hs:sec>`;
  zip.file('Contents/section0.xml', sectionXml);
  return zip.generateAsync({ type: 'uint8array' });
}

describe('blueprintHwpxParser & 원안지↔분류표 배점 교차 검산', () => {
  it('OWPML .hwpx 이원목적분류표에서 문항번호·정답·배점·성취기준·난이도를 추출하고 합계 행은 제외한다', async () => {
    const bytes = await createMockBlueprintHwpx();
    const parsed = await parseBlueprintHwpx(bytes);

    expect(parsed.sourceKind).toBe('hwpx');
    expect(parsed.expectations).toHaveLength(3);
    expect(parsed.expectations[0]).toEqual({
      itemNumber: '1',
      expectedAnswer: '2',
      expectedPoints: 4.5,
      unitName: '지수함수',
      standardCode: '[12수Ⅰ01-01]',
      expectedDifficulty: '하',
    });
    expect(parsed.expectations[2].itemNumber).toBe('서술형 1');
    expect(parsed.generatedAnswerKeyText).toContain('1, 2');
    expect(parsed.generatedBlueprintText).toContain('[12수Ⅰ01-03]');
  });

  it('CSV 이원목적분류표에서 배점을 파싱하고 원안지 표기 배점과 불일치 시 CRITICAL을 탐지한다', () => {
    const csv = `문항번호,정답,배점,성취기준,난이도
1,①,50.0,[12수Ⅰ01-01],중
2,③,50.0,[12수Ⅰ01-03],상`;

    const imported = parseStructuredBlueprintCsv(csv);
    expect(imported.expectations).toHaveLength(2);

    const examItems: ParsedExamItem[] = [
      {
        itemNumber: '1',
        pageNumber: 1,
        itemType: '객관식',
        points: 50.0,
        stem: '1번',
        choices: [],
        conditions: '',
        figureDescription: '',
        hasVisualElement: false,
      },
      {
        itemNumber: '2',
        pageNumber: 1,
        itemType: '객관식',
        points: 45.0, // 분류표(50.0점)와 5점 불일치!
        stem: '2번',
        choices: [],
        conditions: '',
        figureDescription: '',
        hasVisualElement: false,
      },
    ];

    const meta = verifyExamMetadata(examItems, { '1': '1', '2': '3' }, imported.expectations);
    expect(meta.blueprintPointMismatches).toEqual([
      { itemNumber: '2', examPoints: 45.0, blueprintPoints: 50.0 },
    ]);
    expect(
      meta.issues.some((i) => i.code === 'BLUEPRINT_POINTS_MISMATCH' && i.severity === 'CRITICAL')
    ).toBe(true);
  });
});
