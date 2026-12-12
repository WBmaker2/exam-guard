import type * as pdfjsLib from 'pdfjs-dist';
import type { CustomMaskRect } from '../../types/examAudit';

export const PII_KEYWORDS: RegExp[] = [
  /[가-힣A-Za-z0-9]*(고등학교|중학교|초등학교|여고|과고|외고|자사고)/,
  /(출제\s*교사|출제자|출제\s*:|검토\s*교사|담당\s*교사)/,
  /(학년도|중간고사|기말고사|정기고사|지필평가|대외비)/,
  /(성명\s*:|학번\s*:|반\s*번호)/,
];

export function matchPiiKeyword(text: string): string | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  for (const rx of PII_KEYWORDS) {
    const m = cleaned.match(rx);
    if (m) return m[0];
  }
  return null;
}

/**
 * 현재 PDF 페이지의 텍스트 레이어(getTextContent)에서 학교명·출제교사·고사명 등
 * 기관정보 키워드 좌표를 로컬에서 자동 탐지하여 보안 마스킹 박스(CustomMaskRect) 목록을 반환합니다.
 * (이미지 스캔 PDF처럼 텍스트 레이어가 없으면 빈 배열 반환)
 */
export async function detectPiiMaskBoxesOnPdfPage(
  page: pdfjsLib.PDFPageProxy,
  pageNumber: number
): Promise<CustomMaskRect[]> {
  const viewport = page.getViewport({ scale: 1.0 });
  const textContent = await page.getTextContent();
  const detected: CustomMaskRect[] = [];

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
    const hit = matchPiiKeyword(rawItem.str);
    if (!hit) continue;

    // pdfjs transform: [scaleX, skewY, skewX, scaleY, tx, ty] (좌하단 원점)
    const tx = rawItem.transform[4] ?? 0;
    const ty = rawItem.transform[5] ?? 0;
    const fontH = Math.max(10, Math.abs(rawItem.height || rawItem.transform[3] || 14));
    const itemW = Math.max(40, rawItem.width || rawItem.str.length * (fontH * 0.65));

    // 좌상단 정규화 좌표(0..1)로 변환 + 안전 여백 패딩
    const padX = 8;
    const padY = 5;
    const x = Math.max(0, (tx - padX) / viewport.width);
    const y = Math.max(0, (viewport.height - ty - fontH - padY) / viewport.height);
    const width = Math.min(1 - x, (itemW + padX * 2) / viewport.width);
    const height = Math.min(1 - y, (fontH + padY * 2.2) / viewport.height);

    detected.push({
      id: `pii_p${pageNumber}_${detected.length}_${Date.now()}`,
      page: pageNumber,
      x,
      y,
      width: Math.max(0.06, width),
      height: Math.max(0.024, height),
      label: `자동탐지(${hit})`,
    });
  }

  // 같은 줄에 인접한 박스들을 하나로 병합해 깔끔하게 정리
  return mergeNearbyBoxes(detected);
}

function mergeNearbyBoxes(boxes: CustomMaskRect[]): CustomMaskRect[] {
  if (boxes.length <= 1) return boxes;
  const sorted = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
  const merged: CustomMaskRect[] = [];

  for (const box of sorted) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.y - box.y) < 0.025 &&
      box.x <= prev.x + prev.width + 0.06
    ) {
      const right = Math.max(prev.x + prev.width, box.x + box.width);
      const bottom = Math.max(prev.y + prev.height, box.y + box.height);
      prev.x = Math.min(prev.x, box.x);
      prev.y = Math.min(prev.y, box.y);
      prev.width = right - prev.x;
      prev.height = bottom - prev.y;
      prev.label = '기관정보 자동 마스킹';
    } else {
      merged.push({ ...box });
    }
  }

  return merged;
}
