import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import type { CustomMaskRect, NormalizedPdfRect } from '../../types/examAudit';

// Vite 번들 환경에서 pdfjs worker 설정
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface HeaderMaskOptions {
  enabled: boolean;
  topPercent: number; // 상단 마스킹 비율 (예: 12 => 12%)
  maskAllPages: boolean; // false면 1페이지만, true면 모든 페이지 상단 마스킹
  footerEnabled?: boolean; // 하단 꼬리말 일괄 마스킹 활성화 여부
  footerBottomPercent?: number; // 하단 마스킹 비율 (예: 7 => 7%)
  customMaskBoxes?: CustomMaskRect[]; // 사용자가 PDF 캔버스에서 드래그 지정한 자유 마스킹 영역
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

function drawRedactionBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string
) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);

  const pad = Math.min(12, Math.max(4, Math.floor(Math.min(w, h) * 0.12)));
  const innerW = Math.max(8, w - pad * 2);
  const innerH = Math.max(12, h - pad * 2);

  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(x + pad, y + pad, innerW, innerH);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + pad, y + pad, innerW, innerH);

  if (innerW > 90 && innerH > 18) {
    ctx.fillStyle = '#475569';
    ctx.font = `600 ${Math.max(12, Math.min(18, Math.round(innerH * 0.36)))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2, innerW - 12);
  }
}

function hasAnyMaskForPage(pageIndex: number, options: HeaderMaskOptions): boolean {
  const headerApplies = options.enabled && options.topPercent > 0 && (pageIndex === 1 || options.maskAllPages);
  const footerApplies = Boolean(options.footerEnabled && (options.footerBottomPercent ?? 0) > 0);
  const customApplies = Boolean(
    options.customMaskBoxes?.some((box) => box.page === 'all' || box.page === pageIndex)
  );
  return headerApplies || footerApplies || customApplies;
}

function hasAnyMaskConfigured(options: HeaderMaskOptions): boolean {
  return (
    (options.enabled && options.topPercent > 0) ||
    Boolean(options.footerEnabled && (options.footerBottomPercent ?? 0) > 0) ||
    Boolean(options.customMaskBoxes && options.customMaskBoxes.length > 0)
  );
}

function drawAllSecurityMasks(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pageIndex: number,
  options: HeaderMaskOptions
) {
  // 1) 상단 헤더 마스킹
  if (options.enabled && options.topPercent > 0 && (pageIndex === 1 || options.maskAllPages)) {
    const ratio = Math.min(Math.max(options.topPercent, 3), 35) / 100;
    const maskHeight = Math.round(height * ratio);
    drawRedactionBand(
      ctx,
      0,
      0,
      width,
      maskHeight,
      '[보안 마스킹 처리됨 — 학교명·학년·출제교사 정보 제거]'
    );
  }

  // 2) 하단 꼬리말 일괄 마스킹
  if (options.footerEnabled && (options.footerBottomPercent ?? 0) > 0) {
    const ratio = Math.min(Math.max(options.footerBottomPercent ?? 7, 3), 25) / 100;
    const maskHeight = Math.round(height * ratio);
    drawRedactionBand(
      ctx,
      0,
      height - maskHeight,
      width,
      maskHeight,
      '[하단 꼬리말 보안 마스킹 처리됨]'
    );
  }

  // 3) 사용자 자유 드래그 마스킹 박스
  if (options.customMaskBoxes && options.customMaskBoxes.length > 0) {
    for (const box of options.customMaskBoxes) {
      if (box.page !== 'all' && box.page !== pageIndex) continue;
      const rx = Math.round(Math.max(0, Math.min(1, box.x)) * width);
      const ry = Math.round(Math.max(0, Math.min(1, box.y)) * height);
      const rw = Math.round(Math.max(0.01, Math.min(1 - box.x, box.width)) * width);
      const rh = Math.round(Math.max(0.01, Math.min(1 - box.y, box.height)) * height);
      drawRedactionBand(ctx, rx, ry, rw, rh, box.label || '[사용자 지정 보안 마스킹]');
    }
  }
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

  if (hasAnyMaskForPage(pageIndex, options)) {
    drawAllSecurityMasks(ctx, canvas.width, canvas.height, pageIndex, options);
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
 * 특정 페이지의 사용자가 드래그 지정한 도표·그래프 영역(ROI)만 2.5배 고해상도로 크롭해
 * 단일 문항 AI 정밀 재검산에 첨부할 JPEG base64 및 미리보기 data URL을 생성합니다.
 * (보안 마스킹이 겹치는 영역은 크롭 전 물리적으로 먼저 마스킹 처리됩니다.)
 */
export async function cropPageRegionToBase64(
  file: File,
  pageNumber: number,
  rect: NormalizedPdfRect,
  options: HeaderMaskOptions
): Promise<{ previewDataUrl: string; base64Jpeg: string }> {
  const safeX = Math.max(0, Math.min(0.98, rect.x));
  const safeY = Math.max(0, Math.min(0.98, rect.y));
  const safeW = Math.max(0.02, Math.min(1 - safeX, rect.width));
  const safeH = Math.max(0.02, Math.min(1 - safeY, rect.height));

  const sourceCanvas = document.createElement('canvas');
  const sourceCtx = sourceCanvas.getContext('2d');
  if (!sourceCtx) {
    throw new Error('Canvas 2D 컨텍스트를 초기화할 수 없습니다.');
  }

  if (file.type.startsWith('image/')) {
    const bitmap = await createImageBitmap(file);
    sourceCanvas.width = bitmap.width;
    sourceCanvas.height = bitmap.height;
    sourceCtx.drawImage(bitmap, 0, 0);
    bitmap.close();
    if (hasAnyMaskForPage(1, options)) {
      drawAllSecurityMasks(sourceCtx, sourceCanvas.width, sourceCanvas.height, 1, options);
    }
  } else {
    const arrayBuffer = await file.arrayBuffer();
    const pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
    try {
      const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
      const page = await pdfDoc.getPage(safePage);
      // 미세 그래프 눈금 판독을 위한 2.5배 고해상도 렌더링
      const viewport = page.getViewport({ scale: 2.5 });
      sourceCanvas.width = Math.floor(viewport.width);
      sourceCanvas.height = Math.floor(viewport.height);
      sourceCtx.fillStyle = '#FFFFFF';
      sourceCtx.fillRect(0, 0, sourceCanvas.width, sourceCanvas.height);
      await page.render({ canvasContext: sourceCtx, viewport, canvas: sourceCanvas }).promise;

      if (hasAnyMaskForPage(safePage, options)) {
        drawAllSecurityMasks(sourceCtx, sourceCanvas.width, sourceCanvas.height, safePage, options);
      }
    } finally {
      await pdfDoc.destroy();
    }
  }

  const sx = Math.round(safeX * sourceCanvas.width);
  const sy = Math.round(safeY * sourceCanvas.height);
  const sw = Math.max(16, Math.round(safeW * sourceCanvas.width));
  const sh = Math.max(16, Math.round(safeH * sourceCanvas.height));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const cropCtx = cropCanvas.getContext('2d');
  if (!cropCtx) {
    sourceCanvas.width = 0;
    sourceCanvas.height = 0;
    throw new Error('크롭 Canvas 컨텍스트를 생성할 수 없습니다.');
  }

  cropCtx.fillStyle = '#FFFFFF';
  cropCtx.fillRect(0, 0, sw, sh);
  cropCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  const previewDataUrl = cropCanvas.toDataURL('image/jpeg', 0.92);
  const base64Jpeg = previewDataUrl.split(',')[1] ?? '';

  sourceCanvas.width = 0;
  sourceCanvas.height = 0;
  cropCanvas.width = 0;
  cropCanvas.height = 0;

  return { previewDataUrl, base64Jpeg };
}

/**
 * 특정 페이지 번호 목록에 대해서만 마스킹이 적용된 JPEG base64 이미지를 추출합니다.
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
 * 로컬 Canvas에서 시험지 상단 헤더·하단 꼬리말·사용자 지정 자유 마스킹 박스를 물리적으로 덮어쓰고
 * 메타데이터가 제거된 새 PDF로 재조립합니다.
 */
export async function maskPdfHeaderLocally(
  file: File,
  options: HeaderMaskOptions,
  onProgress?: (page: number, total: number) => void
): Promise<MaskedDocumentResult> {
  const arrayBuffer = await file.arrayBuffer();
  const originalBytes = new Uint8Array(arrayBuffer);

  if (file.type.startsWith('image/')) {
    const maskedImageBytes = await maskSingleImageFile(file, options);
    const b64 = uint8ArrayToBase64(maskedImageBytes);
    return {
      bytes: maskedImageBytes,
      base64: b64,
      mimeType: 'image/jpeg',
      pageCount: 1,
      wasMasked: hasAnyMaskConfigured(options),
      pageImages: { 1: b64 },
    };
  }

  const loadingTask = pdfjsLib.getDocument({ data: originalBytes.slice() });
  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;

  if (!hasAnyMaskConfigured(options)) {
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
  newPdf.setTitle('ExamGuard Masked Draft');
  newPdf.setAuthor('');
  newPdf.setSubject('');
  newPdf.setCreator('ExamGuard Local Masker');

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
  if (hasAnyMaskForPage(1, options)) {
    drawAllSecurityMasks(ctx, canvas.width, canvas.height, 1, options);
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
