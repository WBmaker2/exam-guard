import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';

// Vite 번들 환경에서 pdfjs worker 설정
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface HeaderMaskOptions {
  enabled: boolean;
  topPercent: number; // 상단 마스킹 비율 (예: 12 => 12%)
  maskAllPages: boolean; // false면 1페이지만, true면 모든 페이지 상단 마스킹
}

export interface MaskedDocumentResult {
  bytes: Uint8Array;
  base64: string;
  mimeType: 'application/pdf' | 'image/jpeg';
  pageCount: number;
  wasMasked: boolean;
  /**
   * 1-based 페이지 번호 → 마스킹이 반영된 고해상도 JPEG base64 (data URL prefix 제외).
   * Stage 2 도표·그림 문항 멀티모달 검산 및 단일 문항 재검산 시 재사용합니다.
   */
  pageImages: Record<number, string>;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function drawSecurityHeaderMask(ctx: CanvasRenderingContext2D, width: number, height: number, topPercent: number) {
  const clampedRatio = Math.min(Math.max(topPercent, 3), 35) / 100;
  const maskHeight = Math.round(height * clampedRatio);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, maskHeight);

  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(16, 16, width - 32, Math.max(24, maskHeight - 28));
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, width - 32, Math.max(24, maskHeight - 28));

  ctx.fillStyle = '#475569';
  ctx.font = `600 ${Math.max(16, Math.round(width * 0.016))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    '[보안 마스킹 처리됨 — 학교명·학년·출제교사 정보 제거]',
    width / 2,
    16 + Math.max(24, maskHeight - 28) / 2
  );
}

async function renderPdfPageToJpeg(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  renderScale: number,
  options: HeaderMaskOptions
): Promise<{ jpegBytes: Uint8Array; jpegBase64: string; baseWidth: number; baseHeight: number }> {
  const page = await pdfDoc.getPage(pageIndex);
  const viewport = page.getViewport({ scale: renderScale });
  const baseViewport = page.getViewport({ scale: 1.0 });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('브라우저 Canvas 2D 컨텍스트를 초기화할 수 없습니다.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  const shouldMaskPage =
    options.enabled && options.topPercent > 0 && (pageIndex === 1 || options.maskAllPages);
  if (shouldMaskPage) {
    drawSecurityHeaderMask(ctx, canvas.width, canvas.height, options.topPercent);
  }

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.88);
  const jpegBase64 = jpegDataUrl.split(',')[1] ?? '';
  const jpegBytes = dataUrlToUint8Array(jpegDataUrl);

  canvas.width = 0;
  canvas.height = 0;

  return {
    jpegBytes,
    jpegBase64,
    baseWidth: baseViewport.width,
    baseHeight: baseViewport.height,
  };
}

/**
 * 특정 페이지 번호 목록에 대해서만 마스킹이 적용된 JPEG base64 이미지를 추출합니다.
 * (마스킹 비활성화 상태로 Stage 1을 통과했거나, 단일 문항 정밀 재검산 시 해당 쪽 이미지만 추출할 때 사용)
 */
export async function extractMaskedPageImages(
  file: File,
  pageNumbers: number[],
  options: HeaderMaskOptions
): Promise<Record<number, string>> {
  const uniquePages = Array.from(new Set(pageNumbers.filter((n) => Number.isInteger(n) && n >= 1)));
  if (uniquePages.length === 0) return {};

  if (file.type.startsWith('image/')) {
    const maskedImageBytes = await maskSingleImageFile(file, options);
    return { 1: uint8ArrayToBase64(maskedImageBytes) };
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdfDoc = await loadingTask.promise;
  const pageImages: Record<number, string> = {};

  try {
    const scale = pdfDoc.numPages > 10 ? 1.5 : 1.8;
    for (const pNum of uniquePages) {
      if (pNum > pdfDoc.numPages) continue;
      const rendered = await renderPdfPageToJpeg(pdfDoc, pNum, scale, options);
      pageImages[pNum] = rendered.jpegBase64;
    }
  } finally {
    await pdfDoc.destroy();
  }

  return pageImages;
}

/**
 * 로컬 Canvas에서 시험지 상단 학교명·학년·출제교사 헤더 영역을 물리적으로 덮어쓰고
 * 메타데이터가 제거된 새 PDF로 재조립합니다.
 * 동시에 Stage 2 도표·그림 멀티모달 검산용 마스킹 페이지 이미지(pageImages)도 함께 반환합니다.
 */
export async function maskPdfHeaderLocally(
  file: File,
  options: HeaderMaskOptions,
  onProgress?: (page: number, total: number) => void
): Promise<MaskedDocumentResult> {
  const arrayBuffer = await file.arrayBuffer();
  const originalBytes = new Uint8Array(arrayBuffer);

  // 이미지 파일 업로드 지원 (PNG/JPEG/WebP)
  if (file.type.startsWith('image/')) {
    const maskedImageBytes = await maskSingleImageFile(file, options);
    const b64 = uint8ArrayToBase64(maskedImageBytes);
    return {
      bytes: maskedImageBytes,
      base64: b64,
      mimeType: 'image/jpeg',
      pageCount: 1,
      wasMasked: options.enabled,
      pageImages: { 1: b64 },
    };
  }

  const loadingTask = pdfjsLib.getDocument({ data: originalBytes.slice() });
  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;

  if (!options.enabled || options.topPercent <= 0) {
    await pdfDoc.destroy();
    return {
      bytes: originalBytes,
      base64: uint8ArrayToBase64(originalBytes),
      mimeType: 'application/pdf',
      pageCount,
      wasMasked: false,
      pageImages: {},
    };
  }

  const newPdf = await PDFDocument.create();
  // 보안: 새 PDF 메타데이터 초기화
  newPdf.setTitle('ExamGuard Masked Draft');
  newPdf.setAuthor('');
  newPdf.setSubject('');
  newPdf.setCreator('ExamGuard Local Masker');

  // 고해상도 수식/도표 인식을 위해 1.8배 스케일 렌더링
  const renderScale = pageCount > 10 ? 1.5 : 1.85;
  const pageImages: Record<number, string> = {};

  for (let pageIndex = 1; pageIndex <= pageCount; pageIndex += 1) {
    onProgress?.(pageIndex, pageCount);
    const rendered = await renderPdfPageToJpeg(pdfDoc, pageIndex, renderScale, options);
    pageImages[pageIndex] = rendered.jpegBase64;

    const embeddedImage = await newPdf.embedJpg(rendered.jpegBytes);
    const outPage = newPdf.addPage([rendered.baseWidth, rendered.baseHeight]);
    outPage.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: rendered.baseWidth,
      height: rendered.baseHeight,
    });
  }

  await pdfDoc.destroy();
  const maskedBytes = await newPdf.save();

  return {
    bytes: maskedBytes,
    base64: uint8ArrayToBase64(maskedBytes),
    mimeType: 'application/pdf',
    pageCount,
    wasMasked: true,
    pageImages,
  };
}

async function maskSingleImageFile(file: File, options: HeaderMaskOptions): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 컨텍스트를 생성할 수 없습니다.');

  ctx.drawImage(bitmap, 0, 0);
  if (options.enabled && options.topPercent > 0) {
    drawSecurityHeaderMask(ctx, canvas.width, canvas.height, options.topPercent);
  }
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrlToUint8Array(dataUrl);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64Part = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64Part);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
