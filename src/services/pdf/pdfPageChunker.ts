import { PDFDocument } from 'pdf-lib';

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export const STAGE1_CHUNK_PAGE_THRESHOLD = 8;
export const STAGE1_DEFAULT_CHUNK_SIZE = 5;

export interface PdfPageChunkPlan {
  chunkIndex: number; // 0-based
  startPage: number; // 1-based inclusive
  endPage: number; // 1-based inclusive
}

export interface PdfChunkPayload extends PdfPageChunkPlan {
  bytes: Uint8Array;
  base64: string;
}

/**
 * 대용량 다쪽 시험지(8쪽 초과)를 5쪽 단위 청크로 나누기 위한 순수 계획 함수.
 */
export function planPdfPageChunks(
  totalPages: number,
  chunkSize = STAGE1_DEFAULT_CHUNK_SIZE,
  threshold = STAGE1_CHUNK_PAGE_THRESHOLD
): PdfPageChunkPlan[] {
  if (totalPages <= 0) return [];
  if (totalPages <= threshold) {
    return [{ chunkIndex: 0, startPage: 1, endPage: totalPages }];
  }

  const plans: PdfPageChunkPlan[] = [];
  let idx = 0;
  for (let start = 1; start <= totalPages; start += chunkSize) {
    const end = Math.min(totalPages, start + chunkSize - 1);
    plans.push({ chunkIndex: idx, startPage: start, endPage: end });
    idx += 1;
  }
  return plans;
}

/**
 * pdf-lib으로 대용량 PDF 바이트를 지정된 페이지 범위 청크별 하위 PDF로 분할합니다.
 */
export async function splitPdfBytesIntoChunks(
  pdfBytes: Uint8Array,
  plans: PdfPageChunkPlan[]
): Promise<PdfChunkPayload[]> {
  if (plans.length <= 1) {
    return [
      {
        chunkIndex: 0,
        startPage: plans[0]?.startPage ?? 1,
        endPage: plans[0]?.endPage ?? 1,
        bytes: pdfBytes,
        base64: bytesToBase64(pdfBytes),
      },
    ];
  }

  const srcDoc = await PDFDocument.load(pdfBytes);
  const results: PdfChunkPayload[] = [];

  for (const plan of plans) {
    const subDoc = await PDFDocument.create();
    const pageIndices: number[] = [];
    for (let p = plan.startPage; p <= plan.endPage; p += 1) {
      pageIndices.push(p - 1);
    }
    const copiedPages = await subDoc.copyPages(srcDoc, pageIndices);
    for (const pg of copiedPages) {
      subDoc.addPage(pg);
    }
    const subBytes = await subDoc.save();
    results.push({
      ...plan,
      bytes: subBytes,
      base64: bytesToBase64(subBytes),
    });
  }

  return results;
}
