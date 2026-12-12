import type * as pdfjsLib from 'pdfjs-dist';
import type { PdfItemPin } from '../../types/examAudit';
import { normalizeItemNumber } from './examMetaVerifier';

/**
 * PDF 페이지의 텍스트 레이어에서 문항 번호("1.", "4.", "[서술형 1]" 등)의 정규화 좌표를 추출합니다.
 * 텍스트 레이어가 없는 이미지/스캔 PDF에서는 문항 순번 기반 추정 좌표(Fallback)를 제공합니다.
 */
export async function locateExamItemPinsOnPage(
  page: pdfjsLib.PDFPageProxy,
  pageNumber: number,
  expectedItemNumbersOnPage: string[]
): Promise<PdfItemPin[]> {
  if (expectedItemNumbersOnPage.length === 0) return [];

  const viewport = page.getViewport({ scale: 1.0 });
  const textContent = await page.getTextContent();
  const normalizedTargetSet = new Set(expectedItemNumbersOnPage.map(normalizeItemNumber));
  const foundMap = new Map<string, PdfItemPin>();

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
    const str = rawItem.str.trim();
    if (!str) continue;

    // 예: "4.", "4)", "4. [10.5점]", "[서술형 1]", "서술형 1."
    const match = str.match(
      /^(?:\[?((?:서술형|논술형|단답형)\s*\d+)\]?|(\d{1,2})\s*[.)])/
    );
    if (!match) continue;

    const candidate = normalizeItemNumber(match[1] ?? match[2] ?? '');
    if (!normalizedTargetSet.has(candidate) || foundMap.has(candidate)) continue;

    const tx = rawItem.transform[4] ?? 24;
    const ty = rawItem.transform[5] ?? viewport.height * 0.5;
    const fontH = Math.abs(rawItem.height || rawItem.transform[3] || 14);

    const x = Math.max(0.02, Math.min(0.88, tx / viewport.width));
    const y = Math.max(0.06, Math.min(0.92, (viewport.height - ty - fontH) / viewport.height));

    foundMap.set(candidate, {
      itemNumber: candidate,
      pageNumber,
      x,
      y,
    });
  }

  // 스캔/이미지 PDF(텍스트 레이어 미포함) fallback: 해당 쪽 문항들을 세로 균등 위치에 핀 배치
  const sortedTargets = [...expectedItemNumbersOnPage].map(normalizeItemNumber);
  if (foundMap.size < sortedTargets.length) {
    const total = sortedTargets.length;
    sortedTargets.forEach((itemNum, idx) => {
      if (!foundMap.has(itemNum)) {
        const y = 0.19 + (idx / Math.max(total, 1)) * 0.66;
        foundMap.set(itemNum, {
          itemNumber: itemNum,
          pageNumber,
          x: 0.04,
          y: Math.min(0.88, y),
        });
      }
    });
  }

  return sortedTargets
    .map((num) => foundMap.get(num))
    .filter((pin): pin is PdfItemPin => Boolean(pin));
}
