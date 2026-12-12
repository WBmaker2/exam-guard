import { useRef } from 'react';
import { FolderOpen, History, ShieldAlert, Trash2, Upload } from 'lucide-react';
import type { SavedLocalSessionMeta } from '../types/examAudit';

interface SessionManagerBarProps {
  savedSessions: SavedLocalSessionMeta[];
  onLoadLocalSession: (id: string) => void;
  onDeleteLocalSession: (id: string) => void;
  onClearAllLocalSessions: () => void;
  onImportSessionFile: (file: File) => void;
}

export function SessionManagerBar({
  savedSessions,
  onLoadLocalSession,
  onDeleteLocalSession,
  onClearAllLocalSessions,
  onImportSessionFile,
}: SessionManagerBarProps) {
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (files: FileList | null) => {
    const first = files?.[0];
    if (first) {
      onImportSessionFile(first);
    }
    if (importInputRef.current) {
      importInputRef.current.value = '';
    }
  };

  return (
    <section
      aria-label="저장된 검토 세션 복원"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">이전 검토 세션 이어서 하기</h2>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,.examguard.json,.enc,.examguard.enc,application/json"
            onChange={(e) => handleFileChange(e.target.files)}
            className="sr-only"
            data-testid="import-session-input"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            data-testid="import-session-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>세션 파일(.json / .enc) 불러오기</span>
          </button>

          {savedSessions.length > 0 && (
            <button
              type="button"
              onClick={onClearAllLocalSessions}
              data-testid="clear-all-sessions-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>로컬 기록 전체 삭제</span>
            </button>
          )}
        </div>
      </div>

      {savedSessions.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">
          브라우저에 임시 저장된 검토 세션이 없습니다. 동료 교사가 공유한{' '}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">.examguard.json</code> 파일을
          불러오면 API 키 없이도 검토 결과와 수정 메모를 이어서 확인할 수 있습니다.
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {savedSessions.map((item) => (
              <li
                key={item.id}
                data-testid={`saved-session-${item.id}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{item.examTitle}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                    {item.subject} · {item.grade} · {item.totalItems}문항 · 치명 {item.criticalCount}건 ·
                    수정완료 {item.resolvedCount}/{item.totalItems} ·{' '}
                    {new Date(item.savedAt).toLocaleString('ko-KR')}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onLoadLocalSession(item.id)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#1E3A5F] px-2.5 py-1 font-semibold text-white hover:bg-[#162D4A]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>열기</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLocalSession(item.id)}
                    aria-label={`${item.examTitle} 로컬 기록 삭제`}
                    className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <p className="flex items-center gap-1.5 text-[11px] text-amber-800">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              공용 교무실 PC에서는 검토 종료 후 <strong>[로컬 기록 전체 삭제]</strong>를 눌러 브라우저 기록을
              정리하시기 바랍니다. (API 키는 저장되지 않습니다.)
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
