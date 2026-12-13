import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ApiTier } from '../types/examAudit';

export const GOOGLE_AI_STUDIO_API_KEY_URL = 'https://aistudio.google.com/apikey';

interface SecurityNoticeModalProps {
  open: boolean;
  alreadyAccepted: boolean;
  initialApiKey: string;
  onConfirm: (tier: ApiTier, apiKey: string) => void;
  onClose: () => void;
}

export function SecurityNoticeModal({
  open,
  alreadyAccepted,
  initialApiKey,
  onConfirm,
  onClose,
}: SecurityNoticeModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const apiKeyInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const apiKeyInputId = useId();

  const [apiKeyInput, setApiKeyInput] = useState(initialApiKey);
  const [showApiKey, setShowApiKey] = useState(false);
  const [ackConfidential, setAckConfidential] = useState(alreadyAccepted);
  const [ackLocalMasking, setAckLocalMasking] = useState(alreadyAccepted);

  useEffect(() => {
    if (open) {
      setApiKeyInput(initialApiKey);
      setShowApiKey(false);
    }
  }, [open, initialApiKey]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      apiKeyInputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const canSubmit = ackConfidential && ackLocalMasking;

  const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onClose();
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm('free', apiKeyInput.trim());
  };

  return (
    <dialog
      ref={dialogRef}
      className="eg-modal w-full"
      aria-labelledby={titleId}
      onCancel={handleCancel}
    >
      <form onSubmit={handleSubmit} className="flex flex-col max-h-[calc(100dvh-2rem)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3.5 border-b border-slate-200 bg-red-50/70">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 id={titleId} className="text-base font-bold tracking-tight text-slate-900">
                학교 지필평가 출제 보안(대외비) 준수 및 무료 API 키 설정
              </h1>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                본 앱은 <strong>Google AI Studio 무료 티어(Free Tier) API 키 전용</strong>으로 동작합니다.
                보안 수칙을 확인하고 아래에서 API 키를 바로 입력할 수 있습니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="팝업 닫기"
            title="닫기"
            data-testid="security-close-btn"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-100/80 hover:text-slate-900"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-4 space-y-3">
          {/* Warning Summary */}
          <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <ul className="space-y-1 leading-relaxed">
                <li>
                  <strong>무료 티어(Free Tier) API 키</strong>는 Google 서비스 개선에 입력 데이터가 활용될 수 있으므로{' '}
                  <strong>실제 정기고사(중간·기말고사) 원안지 업로드를 금지</strong>합니다. (형성평가·모의평가·기출
                  변형·수행평가 검토 전용)
                </li>
                <li>
                  문항 검토 전 <strong>로컬 상단 헤더 마스킹</strong>을 활성화하여 학교명·학년·출제교사명 등
                  민감 정보를 브라우저에서 먼저 가려 주십시오.
                </li>
                <li>
                  본 앱은 모든 API 요청에 <code className="rounded bg-amber-100 px-1 py-0.5 text-[11px]">store: false</code>를
                  적용하며, 20MB 초과 업로드 파일은 상단 바에서 즉시 삭제할 수 있습니다.
                </li>
              </ul>
            </div>
          </div>

          {/* Fixed Free Tier + Immediate API Key Input */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor={apiKeyInputId}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900"
                >
                  <KeyRound className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  <span>Google AI Studio 무료 API 키</span>
                </label>
                <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  무료 전용 · gemini-3.5-flash-lite
                </span>
              </div>

              <a
                href={GOOGLE_AI_STUDIO_API_KEY_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="modal-aistudio-apikey-link"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
              >
                <span>무료 API 키 발급받기</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>

            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                ref={apiKeyInputRef}
                id={apiKeyInputId}
                type={showApiKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="AIzaSy... 키를 바로 붙여넣으세요 (샘플 체험 시 비워두어도 됩니다)"
                autoComplete="off"
                autoFocus
                data-testid="modal-api-key-input"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={showApiKey ? 'API 키 숨기기' : 'API 키 보기'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <p className="text-[11.5px] leading-relaxed text-slate-600">
              구글 계정 로그인 → <strong>API 키 만들기(Create API key)</strong> 클릭 → 발급된{' '}
              <code className="rounded bg-white/90 px-1 py-0.5 text-[11px] border border-slate-200">AIzaSy...</code> 키를
              복사해 위 입력란에 붙여넣으세요. (상단 무료 티어 배지를 눌러 언제든 입력·수정 가능)
            </p>
          </div>

          {/* Mandatory Checkboxes */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-800">
              <input
                type="checkbox"
                checked={ackConfidential}
                onChange={(e) => setAckConfidential(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-blue-700"
                data-testid="security-check-1"
              />
              <span>
                무료 API 키 환경에서는 실제 정기고사 원안지를 업로드하지 않고, 형성·모의평가·기출 변형 검토 용도로만
                사용할 것을 확인합니다.
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-800">
              <input
                type="checkbox"
                checked={ackLocalMasking}
                onChange={(e) => setAckLocalMasking(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-blue-700"
                data-testid="security-check-2"
              />
              <span>
                학교명·학년·출제교사명이 포함된 시험지 상단 헤더는 전송 전 브라우저 로컬 마스킹으로 제거하며, AI
                검토 결과는 최종 교사 교차 검토의 보조 자료로 활용함을 확인합니다.
              </span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>API 키는 브라우저 메모리에서만 사용됩니다</span>
          </div>

          <div className="flex items-center gap-2">
            {alreadyAccepted && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                취소
              </button>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              data-testid="security-confirm-btn"
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A5F] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162D4A] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {canSubmit ? (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{apiKeyInput.trim() ? 'API 키 적용 및 검토관 시작' : '보안 수칙 확인 및 검토관 시작'}</span>
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
