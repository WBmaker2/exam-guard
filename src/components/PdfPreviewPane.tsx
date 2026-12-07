import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ExamMetaVerification } from '../types/examAudit';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPreviewPaneProps {
  file: File | null;
  currentPage: number;
  onPageChange: (page: number) => void;
  highlightedItemNumber: string | null;
  maskHeaderEnabled: boolean;
  maskTopPercent: number;
  maskAllPages: boolean;
  metaVerification: ExamMetaVerification | null;
}

export function PdfPreviewPane({
  file,
  currentPage,
  onPageChange,
  highlightedItemNumber,
  maskHeaderEnabled,
  maskTopPercent,
  maskAllPages,
  metaVerification,
}: PdfPreviewPaneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1.0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);

  // 파일 변경 시 PDF 또는 이미지 로드
  useEffect(() => {
    let cancelled = false;
    let activeDoc: pdfjsLib.PDFDocumentProxy | null = null;
    let objectUrl: string | null = null;

    setRenderError(null);
    setPdfDoc(null);
    setImageUrl(null);
    setNumPages(0);

    if (!file) return;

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

  const showMaskOverlay =
    maskHeaderEnabled && maskTopPercent > 0 && (currentPage === 1 || maskAllPages);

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

          {/* 객관식 정답 번호(①~⑤) 분포 미니 차트 */}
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

          {/* 메타 경고 목록 */}
          {metaVerification.issues.length > 0 && (
            <ul className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5">
              {metaVerification.issues.map((issue, idx) => (
                <li
                  key={`${issue.code}-${idx}`}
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
        {/* 뷰어 툴바 */}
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
            {numPages > 0 && (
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
          </div>
        </div>

        {/* 뷰어 캔버스 영역 */}
        <div className="relative flex-1 overflow-auto bg-slate-100/80 p-4">
          {!file ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center text-slate-500">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400">
                <FileText className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-700">업로드된 원안지 파일이 없습니다</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                우측 패널에서 지필평가 PDF 또는 이미지를 선택하거나 샘플 모의 원안지를 불러오면 이곳에 실시간
                렌더링됩니다.
              </p>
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
            <div className="mx-auto w-fit relative shadow-[0_4px_16px_rgba(15,23,42,0.1)] bg-white">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="업로드된 시험 원안지"
                  style={{ width: `${Math.round(520 * zoom)}px` }}
                  className="block max-w-none"
                />
              ) : (
                <canvas ref={canvasRef} className="block max-w-full h-auto" />
              )}

              {/* 실시간 로컬 헤더 마스킹 영역 미리보기 오버레이 */}
              {showMaskOverlay && (
                <div
                  aria-label={`상단 ${maskTopPercent}% 보안 마스킹 예정 영역`}
                  style={{ height: `${maskTopPercent}%` }}
                  className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center border-b-2 border-dashed border-slate-500 bg-slate-900/75 px-3 text-center text-white backdrop-blur-[1px]"
                >
                  <div className="inline-flex items-center gap-1.5 rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold">
                    <EyeOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>
                      로컬 마스킹 적용 예정 (상단 {maskTopPercent}% · 전송 전 물리 제거)
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}
