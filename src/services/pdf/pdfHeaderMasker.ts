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

/**
 * 로컬 Canvas에서 시험지 상단 학교명·학년·출제교사 헤더 영역을 물리적으로 덮어쓰고
 * 메타데이터가 제거된 새 PDF로 재조립합니다.
 * (단순 사각형 오버레이와 달리 텍스트 레이어까지 완전 제거되어 보안성이 높습니다.)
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
    return {
      bytes: maskedImageBytes,
      base64: uint8ArrayToBase64(maskedImageBytes),
      mimeType: 'image/jpeg',
      pageCount: 1,
      wasMasked: options.enabled,
    };
  }

  // 마스킹 비활성화 시에도 페이지 수만 계산하여 원본 PDF 전달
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
    };
  }

  const clampedRatio = Math.min(Math.max(options.topPercent, 3), 35) / 100;
  const newPdf = await PDFDocument.create();
  // 보안: 새 PDF 메타데이터 초기화
  newPdf.setTitle('ExamGuard Masked Draft');
  newPdf.setAuthor('');
  newPdf.setSubject('');
  newPdf.setCreator('ExamGuard Local Masker');

  // 고해상도 수식/도표 인식을 위해 1.8배 스케일 렌더링
  const renderScale = pageCount > 10 ? 1.5 : 1.85;

  for (let pageIndex = 1; pageIndex <= pageCount; pageIndex += 1) {
    onProgress?.(pageIndex, pageCount);
    const page = await pdfDoc.getPage(pageIndex);
    const viewport = page.getViewport({ scale: renderScale });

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

    const shouldMaskPage = pageIndex === 1 || options.maskAllPages;
    if (shouldMaskPage) {
      const maskHeight = Math.round(canvas.height * clampedRatio);
      // 물리적 불투명 마스킹
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, maskHeight);

      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(16, 16, canvas.width - 32, Math.max(24, maskHeight - 28));
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.strokeRect(16, 16, canvas.width - 32, Math.max(24, maskHeight - 28));

      ctx.fillStyle = '#475569';
      ctx.font = `600 ${Math.max(16, Math.round(canvas.width * 0.016))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        '[보안 마스킹 처리됨 — 학교명·학년·출제교사 정보 제거]',
        canvas.width / 2,
        16 + Math.max(24, maskHeight - 28) / 2
      );
    }

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
    const embeddedImage = await newPdf.embedJpg(jpegBytes);

    // 원본 PDF 포인트 크기 유지
    const baseViewport = page.getViewport({ scale: 1.0 });
    const outPage = newPdf.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });

    canvas.width = 0;
    canvas.height = 0;
  }

  await pdfDoc.destroy();
  const maskedBytes = await newPdf.save();

  return {
    bytes: maskedBytes,
    base64: uint8ArrayToBase64(maskedBytes),
    mimeType: 'application/pdf',
    pageCount,
    wasMasked: true,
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
    const ratio = Math.min(Math.max(options.topPercent, 3), 35) / 100;
    const maskHeight = Math.round(canvas.height * ratio);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, maskHeight);
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(12, 12, canvas.width - 24, Math.max(24, maskHeight - 24));
    ctx.fillStyle = '#475569';
    ctx.font = `600 ${Math.max(14, Math.round(canvas.width * 0.018))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      '[보안 마스킹 처리됨]',
      canvas.width / 2,
      12 + Math.max(24, maskHeight - 24) / 2
    );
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
