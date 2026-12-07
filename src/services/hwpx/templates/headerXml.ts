/**
 * OWPML Contents/header.xml
 * - 기본 글꼴: 맑은 고딕 (한글·영문·한자·기호)
 * - charPr IDs:
 *   0: 본문 (10pt, #111827)
 *   1: 문서 제목 (16pt Bold, #0F172A)
 *   2: 절 제목 (11.5pt Bold, #1E3A5F)
 *   3: 표 헤더 (9.5pt Bold, #0F172A)
 *   4: 치명 경고 (9.5pt Bold, #B91C1C)
 *   5: 주의 경고 (9.5pt Bold, #B45309)
 *   6: 보조 설명 (8.5pt, #475569)
 * - paraPr IDs:
 *   0: 기본 왼쪽 정렬
 *   1: 가운데 정렬 (제목/표 헤더/서명란)
 *   2: 섹션 제목 여백
 * - borderFill IDs:
 *   1: 투명 테두리
 *   2: 기본 표 테두리 (흰색 배경, 회색 0.12mm 실선)
 *   3: 표 헤더 셀 (연한 청회색 #EEF2F7 배경, 회색 0.12mm 실선)
 *   4: 치명 이슈 강조 셀 (#FEF2F2 배경)
 */
export function buildHeaderXml(): string {
  const langs = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'];
  const fontFacesXml = langs
    .map(
      (lang) => `      <hh:fontface lang="${lang}" fontCnt="1">
        <hh:font id="0" face="맑은 고딕" type="TTF" isEmbedded="0">
          <hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/>
        </hh:font>
      </hh:fontface>`
    )
    .join('\n');

  const charPr = (id: number, height: number, textColor: string, bold = false) => `      <hh:charPr id="${id}" height="${height}" textColor="${textColor}" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">
        <hh:fontRef hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>
        <hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>
        <hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>
        <hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>
        <hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>${bold ? '\n        <hh:bold/>' : ''}
      </hh:charPr>`;

  const borderCell = (id: number, faceColor: string) => `      <hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:slash type="NONE" Crooked="0" isCounter="0"/>
        <hh:backSlash type="NONE" Crooked="0" isCounter="0"/>
        <hh:leftBorder type="SOLID" width="0.12 mm" color="#94A3B8"/>
        <hh:rightBorder type="SOLID" width="0.12 mm" color="#94A3B8"/>
        <hh:topBorder type="SOLID" width="0.12 mm" color="#94A3B8"/>
        <hh:bottomBorder type="SOLID" width="0.12 mm" color="#94A3B8"/>
        <hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>
        <hc:fillBrush>
          <hc:winBrush faceColor="${faceColor}" hatchColor="#999999" alpha="0"/>
        </hc:fillBrush>
      </hh:borderFill>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hh:head xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" version="1.4" secCnt="1">
  <hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/>
  <hh:refList>
    <hh:fontfaces itemCnt="7">
${fontFacesXml}
    </hh:fontfaces>
    <hh:borderFills itemCnt="4">
      <hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:slash type="NONE" Crooked="0" isCounter="0"/>
        <hh:backSlash type="NONE" Crooked="0" isCounter="0"/>
        <hh:leftBorder type="NONE" width="0.1 mm" color="#000000"/>
        <hh:rightBorder type="NONE" width="0.1 mm" color="#000000"/>
        <hh:topBorder type="NONE" width="0.1 mm" color="#000000"/>
        <hh:bottomBorder type="NONE" width="0.1 mm" color="#000000"/>
        <hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>
      </hh:borderFill>
${borderCell(2, '#FFFFFF')}
${borderCell(3, '#EEF2F7')}
${borderCell(4, '#FEF2F2')}
    </hh:borderFills>
    <hh:charProperties itemCnt="7">
${charPr(0, 1000, '#111827', false)}
${charPr(1, 1600, '#0F172A', true)}
${charPr(2, 1150, '#1E3A5F', true)}
${charPr(3, 950, '#0F172A', true)}
${charPr(4, 950, '#B91C1C', true)}
${charPr(5, 950, '#B45309', true)}
${charPr(6, 850, '#475569', false)}
    </hh:charProperties>
    <hh:tabProperties itemCnt="1">
      <hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/>
    </hh:tabProperties>
    <hh:numberings itemCnt="1">
      <hh:numbering id="1" start="0"/>
    </hh:numberings>
    <hh:paraProperties itemCnt="3">
      <hh:paraPr id="0" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">
        <hh:align horizontal="LEFT" vertical="BASELINE"/>
        <hh:lineSpacing type="PERCENT" value="150" unit="HWPUNIT"/>
        <hh:margin>
          <hc:intent value="0" unit="HWPUNIT"/>
          <hc:left value="0" unit="HWPUNIT"/>
          <hc:right value="0" unit="HWPUNIT"/>
          <hc:prev value="160" unit="HWPUNIT"/>
          <hc:next value="160" unit="HWPUNIT"/>
        </hh:margin>
      </hh:paraPr>
      <hh:paraPr id="1" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">
        <hh:align horizontal="CENTER" vertical="BASELINE"/>
        <hh:lineSpacing type="PERCENT" value="150" unit="HWPUNIT"/>
        <hh:margin>
          <hc:intent value="0" unit="HWPUNIT"/>
          <hc:left value="0" unit="HWPUNIT"/>
          <hc:right value="0" unit="HWPUNIT"/>
          <hc:prev value="200" unit="HWPUNIT"/>
          <hc:next value="200" unit="HWPUNIT"/>
        </hh:margin>
      </hh:paraPr>
      <hh:paraPr id="2" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">
        <hh:align horizontal="LEFT" vertical="BASELINE"/>
        <hh:lineSpacing type="PERCENT" value="150" unit="HWPUNIT"/>
        <hh:margin>
          <hc:intent value="0" unit="HWPUNIT"/>
          <hc:left value="0" unit="HWPUNIT"/>
          <hc:right value="0" unit="HWPUNIT"/>
          <hc:prev value="450" unit="HWPUNIT"/>
          <hc:next value="200" unit="HWPUNIT"/>
        </hh:margin>
      </hh:paraPr>
    </hh:paraProperties>
    <hh:styles itemCnt="1">
      <hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>
    </hh:styles>
  </hh:refList>
</hh:head>
`;
}
