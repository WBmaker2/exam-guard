import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crop,
  EyeOff,
  FileText,
  Hand,
  MapPin,
  ScanSearch,
  SquareDashedBottom,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { locateExamItemPinsOnPage } from '../services/pdf/pdfItemLocator';
import { detectPiiMaskBoxesOnPdfPage } from '../services/pdf/pdfPiiDetector';
import type {
  CustomMaskRect,
  ExamItemAudit,
  ExamMetaVerification,
  NormalizedPdfRect,
  ParsedExamItem,
  PdfItemPin,
  RoiCropSelection,
} from '../types/examAudit';
import { MathText } from './MathText';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type CanvasToolMode = 'view' | 'mask' | 'roi';

interface PdfPreviewPaneProps {
  file: File | null;
  hwpxPreviewItems?: ParsedExamItem[];
  audits?: ExamItemAudit[];
  currentPage: number;
  onPageChange: (page: number) => void;
  onSelectItemPin?: (itemNumber: string) => void;
  highlightedItemNumber: string | null;
  maskHeaderEnabled: boolean;
  maskTopPercent: number;
  maskAllPages: boolean;
  maskFooterEnabled: boolean;
  maskFooterPercent: number;
  customMaskBoxes: CustomMaskRect[];
  onAddCustomMaskBox: (rect: NormalizedPdfRect, page: number | 'all') => void;
  onAddAutoDetectedMasks: (boxes: CustomMaskRect[]) => void;
  onRemoveCustomMaskBox: (id: string) => void;
  onToggleCustomMaskScope: (id: string, currentPage: number) => void;
  activeRoiCrop: RoiCropSelection | null;
  onCaptureRoiCrop: (pageNumber: number, rect: NormalizedPdfRect) => void;
  onClearRoiCrop: () => void;
  metaVerification: ExamMetaVerification | null;
}

export function PdfPreviewPane({
  file,
  hwpxPreviewItems = [],
  audits = [],
  currentPage,
  onPageChange,
  onSelectItemPin,
  highlightedItemNumber,
  maskHeaderEnabled,
  maskTopPercent,
  maskAllPages,
  maskFooterEnabled,
  maskFooterPercent,
  customMaskBoxes,
  onAddCustomMaskBox,
  onAddAutoDetectedMasks,
  onRemoveCustomMaskBox,
  onToggleCustomMaskScope,
  activeRoiCrop,
  onCaptureRoiCrop,
  onClearRoiCrop,
  metaVerification,
}: PdfPreviewPaneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1.0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [isScanningPii, setIsScanningPii] = useState(false);
  const [piiScanNotice, setPiiScanNotice] = useState<string | null>(null);
  const [itemPins, setItemPins] = useState<PdfItemPin[]>([]);

  const [toolMode, setToolMode] = useState<CanvasToolMode>('view');
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  const isHwpxFile = Boolean(file?.name.toLowerCase().endsWith('.hwpx'));

  // 파일 변경 시 PDF 또는 이미지 로드
  useEffect(() => {
    let cancelled = false;
    let activeDoc: pdfjsLib.PDFDocumentProxy | null = null;
    let objectUrl: string | null = null;

    setRenderError(null);
    setPiiScanNotice(null);
    setPdfDoc(null);
    setImageUrl(null);
    setNumPages(0);

    if (!file || file.name.toLowerCase().endsWith('.hwpx')) return;

    if (file.type.startsWith('image/')) {
      objectUrl = URL.createObjectURL(file);
      setImageUrl(objectUrl);
      setNumPages(1);
      return () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    setIsLoadingDoc(true);
    file
      .arrayBuffer()
      .then((buf) => pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise)
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        activeDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setIsLoadingDoc(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setRenderError(
            `PDF 미리보기를 불러오지 못했습니다: ${err instanceof Error ? err.message : String(err)}`
          );
          setIsLoadingDoc(false);
        }
      });

    return () => {
      cancelled = true;
      if (activeDoc) {
        activeDoc.destroy();
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [file]);

  // 페이지 또는 배율 변경 시 Canvas 렌더링
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const safePage = Math.min(Math.max(1, currentPage), pdfDoc.numPages);

    pdfDoc
      .getPage(safePage)
      .then((page) => {
        if (cancelled || !canvasRef.current) return;
        const viewport = page.getViewport({ scale: 1.25 * zoom });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        return renderTask.promise;
      })
      .catch((err) => {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setRenderError('PDF 페이지 렌더링 중 오류가 발생했습니다.');
        }
      });

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, currentPage, zoom]);

  // 현재 페이지의 검토 문항 위치 핀(Pin) 자동 계산
  useEffect(() => {
    let cancelled = false;
    if (!pdfDoc || audits.length === 0) {
      setItemPins([]);
      return;
    }

    const pageItems = audits
      .filter((a) => a.pageNumber === currentPage && a.severity !== 'PASS')
      .map((a) => a.itemNumber);

    if (pageItems.length === 0) {
      setItemPins([]);
      return;
    }

    const safePage = Math.min(Math.max(1, currentPage), pdfDoc.numPages);
    pdfDoc
      .getPage(safePage)
      .then((page) => locateExamItemPinsOnPage(page, safePage, pageItems))
      .then((pins) => {
        if (!cancelled) setItemPins(pins);
      })
      .catch(() => {
        if (!cancelled) setItemPins([]);
      });

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage, audits]);

  const handleAutoDetectPii = async () => {
    if (!pdfDoc) return;
    setIsScanningPii(true);
    setPiiScanNotice(null);
    try {
      const safePage = Math.min(Math.max(1, currentPage), pdfDoc.numPages);
      const page = await pdfDoc.getPage(safePage);
      const boxes = await detectPiiMaskBoxesOnPdfPage(page, safePage);
      if (boxes.length > 0) {
        onAddAutoDetectedMasks(boxes);
        setPiiScanNotice(`${safePage}쪽에서 기관정보·출제자 키워드 ${boxes.length}곳을 자동 마스킹했습니다.`);
      } else {
        setPiiScanNotice(
          '텍스트 레이어에서 기관정보 키워드가 감지되지 않았습니다. (스캔 PDF는 상단 헤더 마스킹 또는 드래그 마스킹을 이용하세요.)'
        );
      }
    } catch {
      setPiiScanNotice('기관정보 자동 스캔 중 오류가 발생했습니다.');
    } finally {
      setIsScanningPii(false);
    }
  };

  const getNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (toolMode === 'view' || !file) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = getNormalizedPoint(e);
    if (pt) setDragCurrent(pt);
  };

  const handlePointerUp = () => {
    if (!dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }

    const x = Math.min(dragStart.x, dragCurrent.x);
    const y = Math.min(dragStart.y, dragCurrent.y);
    const width = Math.abs(dragCurrent.x - dragStart.x);
    const height = Math.abs(dragCurrent.y - dragStart.y);

    setDragStart(null);
    setDragCurrent(null);

    if (width < 0.03 || height < 0.02) return;

    if (toolMode === 'mask') {
      onAddCustomMaskBox({ x, y, width, height }, currentPage);
    } else if (toolMode === 'roi') {
      onCaptureRoiCrop(currentPage, { x, y, width, height });
      setToolMode('view');
    }
  };

  const liveDraftRect: NormalizedPdfRect | null =
    dragStart && dragCurrent
      ? {
          x: Math.min(dragStart.x, dragCurrent.x),
          y: Math.min(dragStart.y, dragCurrent.y),
          width: Math.abs(dragCurrent.x - dragStart.x),
          height: Math.abs(dragCurrent.y - dragStart.y),
        }
      : null;

  const showMaskOverlay =
    maskHeaderEnabled && maskTopPercent > 0 && (currentPage === 1 || maskAllPages);
  const showFooterOverlay = maskFooterEnabled && maskFooterPercent > 0;
  const visibleCustomMasks = customMaskBoxes.filter(
    (b) => b.page === 'all' || b.page === currentPage
  );

  return (
    <aside className="flex flex-col gap-3 lg:h-[calc(100dvh-5.5rem)] lg:sticky lg:top-[4.5rem]">
      {/* 결정론적 1차 배점·문항 구조 검산 요약 카드 */}
      {metaVerification && (
        <section
          aria-label="배점 및 문항 구조 검산 요약"
          className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">결정론적 배점·구조 검산</h2>
            <span
              data-testid="total-score-badge"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                metaVerification.isTotalExactly100
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              {metaVerification.isTotalExactly100 ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              총점 {metaVerification.totalPoints.toFixed(1)}점
              {!metaVerification.isTotalExactly100 &&
                ` (${metaVerification.scoreDeltaFrom100 > 0 ? '+' : ''}${metaVerification.scoreDeltaFrom100.toFixed(1)})`}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 px-2 py-1.5">
              <div className="text-[11px] text-slate-500">전체 문항</div>
              <div className="text-sm font-bold tabular-nums text-slate-900">
                {metaVerification.totalItems}문항
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-2 py-1.5">
              <div className="text-[11px] text-slate-500">객관식</div>
              <div className="text-sm font-bold tabular-nums text-slate-900">
                {metaVerification.objectiveCount} ({metaVerification.objectivePoints.toFixed(1)}점)
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-2 py-1.5">
              <div className="text-[11px] text-slate-500">서답형</div>
              <div className="text-sm font-bold tabular-nums text-slate-900">
                {metaVerification.subjectiveCount} ({metaVerification.subjectivePoints.toFixed(1)}점)
              </div>
            </div>
          </div>

          {metaVerification.choiceDistribution.some((c) => c.count > 0) && (
            <div className="mt-3 pt-2.5 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
                <span className="font-medium">객관식 정답 번호 분포</span>
                <span className="text-[11px] text-slate-500">35% 초과 시 편중 주의</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {metaVerification.choiceDistribution.map((entry) => {
                  const circled = ['①', '②', '③', '④', '⑤'][Number(entry.choice) - 1] ?? entry.choice;
                  return (
                    <div key={entry.choice} className="flex flex-col items-center gap-1">
                      <div className="h-10 w-full rounded bg-slate-100 flex items-end overflow-hidden p-0.5">
                        <div
                          className={`w-full rounded-sm transition-all ${
                            entry.isBiased ? 'bg-amber-500' : 'bg-[#1E3A5F]'
                          }`}
                          style={{ height: `${Math.min(100, Math.max(entry.count > 0 ? 14 : 0, entry.percentage * 2))}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-medium tabular-nums text-slate-700">
                        {circled} {entry.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {metaVerification.issues.length > 0 && (
            <ul className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5">
              {metaVerification.issues.map((issue, idx) => (
                <li
                  key={`${issue.code}-${idx}`}
                  data-testid={`meta-issue-${issue.code}`}
                  className={`rounded-md px-2.5 py-1.5 text-xs leading-snug ${
                    issue.severity === 'CRITICAL'
                      ? 'bg-red-50 text-red-800 border border-red-200/80'
                      : 'bg-amber-50 text-amber-900 border border-amber-200/80'
                  }`}
                >
                  {issue.message}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 원안지 PDF / 이미지 뷰어 */}
      <section
        aria-label="원안지 PDF 미리보기"
        className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        {/* 상단 페이지/줌 툴바 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3.5 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <span className="truncate text-xs font-semibold text-slate-800">
              {file ? file.name : '원안지 미리보기'}
            </span>
            {highlightedItemNumber && (
              <span
                data-testid="pdf-highlighted-item"
                className="shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-semibold text-blue-800"
              >
                {highlightedItemNumber}번 위치
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!isHwpxFile && numPages > 0 && (
              <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                  disabled={currentPage <= 1}
                  aria-label="이전 페이지"
                  className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span
                  data-testid="pdf-page-indicator"
                  className="px-1.5 text-xs font-medium tabular-nums text-slate-700"
                >
                  {currentPage} / {numPages}
                </span>
                <button
                  type="button"
                  onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}
                  disabled={currentPage >= numPages}
                  aria-label="다음 페이지"
                  className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {!isHwpxFile && (
              <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
                  aria-label="축소"
                  className="rounded p-1 text-slate-600 hover:bg-slate-100"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-9 text-center text-[11px] font-medium tabular-nums text-slate-600">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.0, Math.round((z + 0.15) * 100) / 100))}
                  aria-label="확대"
                  className="rounded p-1 text-slate-600 hover:bg-slate-100"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Track 3 & PII 자동탐지: 자유 마스킹 / 도표 ROI 크롭 모드 바 */}
        {file && !isHwpxFile && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="캔버스 도구 모드">
              <button
                type="button"
                onClick={() => setToolMode('view')}
                aria-pressed={toolMode === 'view'}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                  toolMode === 'view'
                    ? 'bg-[#1E3A5F] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Hand className="h-3 w-3" aria-hidden="true" />
                <span>보기</span>
              </button>

              <button
                type="button"
                onClick={() => setToolMode('mask')}
                aria-pressed={toolMode === 'mask'}
                data-testid="pdf-mode-mask-btn"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                  toolMode === 'mask'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <SquareDashedBottom className="h-3 w-3" aria-hidden="true" />
                <span>자유 마스킹 ({customMaskBoxes.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setToolMode('roi')}
                aria-pressed={toolMode === 'roi'}
                data-testid="pdf-mode-roi-btn"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                  toolMode === 'roi'
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Crop className="h-3 w-3" aria-hidden="true" />
                <span>도표 크롭(ROI)</span>
              </button>

              {pdfDoc && (
                <button
                  type="button"
                  disabled={isScanningPii}
                  onClick={handleAutoDetectPii}
                  data-testid="pdf-auto-pii-btn"
                  title="현재 페이지 텍스트에서 학교명·출제교사·고사명 키워드를 자동 탐지해 마스킹 박스를 추가합니다."
                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <ScanSearch className="h-3 w-3" aria-hidden="true" />
                  <span>{isScanningPii ? '탐지 중...' : '기관정보 자동탐지'}</span>
                </button>
              )}
            </div>

            <span className="text-slate-500">
              {toolMode === 'mask'
                ? '가릴 영역을 드래그하세요'
                : toolMode === 'roi'
                  ? '확대할 도표 영역을 드래그하세요'
                  : activeRoiCrop
                    ? `ROI 캡처됨 (${activeRoiCrop.pageNumber}쪽)`
                    : itemPins.length > 0
                      ? `이슈 핀 ${itemPins.length}개`
                      : '마스킹·크롭 지원'}
            </span>
          </div>
        )}

        {piiScanNotice && (
          <div
            data-testid="pii-scan-notice"
            className="border-b border-amber-200 bg-amber-50/70 px-3.5 py-1.5 text-[11px] text-amber-950"
          >
            {piiScanNotice}
          </div>
        )}

        {/* 캡처된 도표 ROI 미리보기 스트립 */}
        {activeRoiCrop && (
          <div
            data-testid="roi-crop-banner"
            className="flex items-center justify-between gap-2 border-b border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={activeRoiCrop.previewDataUrl}
                alt="크롭된 도표 영역"
                className="h-10 w-16 rounded border border-blue-300 bg-white object-contain shrink-0"
              />
              <div className="min-w-0">
                <p className="font-semibold text-blue-950 truncate">
                  {activeRoiCrop.pageNumber}쪽 고해상도 도표 ROI 준비됨
                </p>
                <p className="text-[11px] text-blue-800 truncate">
                  우측 문항 카드의 [정답 수정 · 재검산] 실행 시 자동 첨부됩니다.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearRoiCrop}
              className="shrink-0 rounded border border-blue-300 bg-white px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-50"
            >
              해제
            </button>
          </div>
        )}

        {/* 뷰어 캔버스 영역 */}
        <div className="relative flex-1 overflow-auto bg-slate-100/80 p-4">
          {!file ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center text-slate-500">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400">
                <FileText className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-700">업로드된 원안지 파일이 없습니다</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                우측 패널에서 지필평가 PDF, 이미지 또는 한글(.hwpx) 원안지를 선택하거나 샘플 모의 원안지를
                불러오면 이곳에 실시간 표시됩니다.
              </p>
            </div>
          ) : isHwpxFile ? (
            <div
              data-testid="hwpx-exam-preview"
              className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-slate-900">한글(.hwpx) 원안지 직접 파싱 미리보기</span>
                <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums">
                  {hwpxPreviewItems.length}문항 원문 추출됨
                </span>
              </div>
              {hwpxPreviewItems.length === 0 ? (
                <p className="text-slate-500">HWPX 원안지 문항을 읽는 중...</p>
              ) : (
                <ul className="space-y-2.5">
                  {hwpxPreviewItems.map((it) => (
                    <li
                      key={it.itemNumber}
                      className={`rounded-lg border p-2.5 ${
                        highlightedItemNumber === it.itemNumber
                          ? 'border-blue-500 bg-blue-50/40'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-900 mb-1">
                        <span>
                          {it.itemNumber}번 ({it.itemType})
                        </span>
                        <span className="tabular-nums text-slate-600">{it.points}점</span>
                      </div>
                      <p className="text-slate-800 leading-relaxed">
                        <MathText text={it.stem} />
                      </p>
                      {it.choices.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-700">
                          {it.choices.map((c) => (
                            <span key={c.label}>
                              ({c.label}) <MathText text={c.text} />
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : renderError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800">
              {renderError}
            </div>
          ) : isLoadingDoc ? (
            <div className="flex h-full min-h-[260px] items-center justify-center text-xs text-slate-500">
              PDF 문서를 렌더링하는 중...
            </div>
          ) : (
            <div
              ref={stageRef}
              data-testid="pdf-canvas-stage"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className={`mx-auto w-fit relative select-none shadow-[0_4px_16px_rgba(15,23,42,0.1)] bg-white ${
                toolMode !== 'view' ? 'cursor-crosshair touch-none' : ''
              }`}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="업로드된 시험 원안지"
                  draggable={false}
                  style={{ width: `${Math.round(520 * zoom)}px` }}
                  className="block max-w-none"
                />
              ) : (
                <canvas ref={canvasRef} className="block max-w-full h-auto" />
              )}

              {/* 상단 헤더 로컬 마스킹 오버레이 */}
              {showMaskOverlay && (
                <div
                  aria-label={`상단 ${maskTopPercent}% 보안 마스킹 예정 영역`}
                  style={{ height: `${maskTopPercent}%` }}
                  className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center border-b-2 border-dashed border-slate-500 bg-slate-900/75 px-3 text-center text-white backdrop-blur-[1px]"
                >
                  <div className="inline-flex items-center gap-1.5 rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold">
                    <EyeOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>상단 헤더 마스킹 ({maskTopPercent}%)</span>
                  </div>
                </div>
              )}

              {/* 하단 꼬리말 로컬 마스킹 오버레이 */}
              {showFooterOverlay && (
                <div
                  aria-label={`하단 ${maskFooterPercent}% 꼬리말 보안 마스킹 예정 영역`}
                  style={{ height: `${maskFooterPercent}%` }}
                  className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center border-t-2 border-dashed border-slate-500 bg-slate-900/75 px-3 text-center text-white backdrop-blur-[1px]"
                >
                  <div className="inline-flex items-center gap-1.5 rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold">
                    <EyeOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>하단 꼬리말 마스킹 ({maskFooterPercent}%)</span>
                  </div>
                </div>
              )}

              {/* 사용자 자유 지정 마스킹 박스들 */}
              {visibleCustomMasks.map((box) => (
                <div
                  key={box.id}
                  data-testid={`custom-mask-box-${box.id}`}
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.width * 100}%`,
                    height: `${box.height * 100}%`,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute border-2 border-dashed border-amber-400 bg-slate-900/80 text-white flex flex-col items-center justify-center p-1"
                >
                  <div className="flex items-center gap-1 rounded bg-slate-950/90 px-1.5 py-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => onToggleCustomMaskScope(box.id, currentPage)}
                      className="font-semibold text-amber-300 hover:underline"
                      title="현재 페이지만 적용 / 모든 페이지 적용 전환"
                    >
                      {box.page === 'all' ? '전체 쪽' : `${box.page}쪽만`}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveCustomMaskBox(box.id)}
                      aria-label="사용자 마스킹 박스 삭제"
                      className="text-slate-300 hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}

              {/* 검토 이슈 문항 위치 핀(Pin) 오버레이 */}
              {toolMode === 'view' &&
                itemPins.map((pin) => {
                  const audit = audits.find((a) => a.itemNumber === pin.itemNumber);
                  if (!audit) return null;
                  const pinCls =
                    audit.severity === 'CRITICAL'
                      ? 'bg-red-600 text-white border-white'
                      : audit.severity === 'WARNING'
                        ? 'bg-amber-500 text-white border-white'
                        : 'bg-blue-600 text-white border-white';
                  const isActive = highlightedItemNumber === pin.itemNumber;
                  return (
                    <button
                      key={`pin-${pin.itemNumber}`}
                      type="button"
                      data-testid={`pdf-item-pin-${pin.itemNumber}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItemPin?.(pin.itemNumber);
                      }}
                      style={{
                        left: `${Math.max(1, pin.x * 100 - 2)}%`,
                        top: `${pin.y * 100}%`,
                      }}
                      title={`${pin.itemNumber}번 (${audit.severity}) 이슈 위치`}
                      className={`absolute inline-flex items-center gap-0.5 rounded-full border-2 px-1.5 py-0.5 text-[10px] font-bold shadow-md transition-transform hover:scale-105 ${pinCls} ${
                        isActive ? 'ring-2 ring-blue-500 scale-105' : ''
                      }`}
                    >
                      <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>{pin.itemNumber}</span>
                    </button>
                  );
                })}

              {/* 현재 캡처된 ROI 영역 표시 */}
              {activeRoiCrop && activeRoiCrop.pageNumber === currentPage && (
                <div
                  style={{
                    left: `${activeRoiCrop.rect.x * 100}%`,
                    top: `${activeRoiCrop.rect.y * 100}%`,
                    width: `${activeRoiCrop.rect.width * 100}%`,
                    height: `${activeRoiCrop.rect.height * 100}%`,
                  }}
                  className="pointer-events-none absolute border-2 border-blue-600 bg-blue-500/15"
                >
                  <span className="inline-block bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    ROI 크롭
                  </span>
                </div>
              )}

              {/* 드래그 중인 라이브 사각형 */}
              {liveDraftRect && (
                <div
                  style={{
                    left: `${liveDraftRect.x * 100}%`,
                    top: `${liveDraftRect.y * 100}%`,
                    width: `${liveDraftRect.width * 100}%`,
                    height: `${liveDraftRect.height * 100}%`,
                  }}
                  className={`pointer-events-none absolute border-2 border-dashed ${
                    toolMode === 'roi'
                      ? 'border-blue-600 bg-blue-500/20'
                      : 'border-amber-400 bg-slate-900/50'
                  }`}
                />
              )}
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}
