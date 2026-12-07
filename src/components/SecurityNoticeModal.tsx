import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ApiTier } from '../types/examAudit';

interface SecurityNoticeModalProps {
  open: boolean;
  alreadyAccepted: boolean;
  initialTier: ApiTier;
  onConfirm: (tier: ApiTier) => void;
  onClose: () => void;
}

const TIER_OPTIONS: Array<{
  value: ApiTier;
  label: string;
  badge: string;
  description: string;
}> = [
  {
    value: 'free',
    label: '무료 티어 (Free Tier API 키)',
    badge: '형성·모의평가 전용',
    description:
      '입력 데이터가 Google 서비스 개선에 활용될 수 있으므로, 정기고사 원안지가 아닌 형성평가·모의평가·기출 변형·수행평가 문항 검토에만 사용합니다.',
  },
  {
    value: 'paid',
    label: '유료 티어 (Paid Tier API 키)',
    badge: '데이터 미학습 보장',
    description:
      'Google Cloud 결제 계정이 연동된 유료 API 키 환경입니다. API 입력 데이터는 모델 학습에 사용되지 않으며, 로컬 헤더 마스킹과 store=false가 기본 적용됩니다.',
  },
  {
    value: 'institutional',
    label: '기관 승인 환경 (학교/교육청 계약)',
    badge: '기관 보안 정책 준수',
    description:
      '소속 기관의 보안 심의 및 데이터 처리 협약을 거친 승인 키 환경입니다. 출제 보안 지침에 따라 헤더 마스킹 후 검토합니다.',
  },
];

export function SecurityNoticeModal({
  open,
  alreadyAccepted,
  initialTier,
  onConfirm,
  onClose,
}: SecurityNoticeModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const blockNoticeId = useId();

  const [selectedTier, setSelectedTier] = useState<ApiTier>(initialTier);
  const [ackConfidential, setAckConfidential] = useState(alreadyAccepted);
  const [ackLocalMasking, setAckLocalMasking] = useState(alreadyAccepted);
  const [cancelBlockedNotice, setCancelBlockedNotice] = useState(false);

  useEffect(() => {
    setSelectedTier(initialTier);
  }, [initialTier]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setCancelBlockedNotice(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const canSubmit = ackConfidential && ackLocalMasking;

  const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    if (!alreadyAccepted) {
      event.preventDefault();
      setCancelBlockedNotice(true);
    } else {
      onClose();
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm(selectedTier);
  };

  return (
    <dialog
      ref={dialogRef}
      className="eg-modal w-full"
      aria-labelledby={titleId}
      onCancel={handleCancel}
      {...(!alreadyAccepted ? ({ closedby: 'none' } as Record<string, string>) : {})}
    >
      <form onSubmit={handleSubmit} className="flex flex-col max-h-[calc(100dvh-2rem)]">
        {/* Header */}
        <div className="flex items-start gap-3 px-6 pt-5 pb-3.5 border-b border-slate-200 bg-red-50/70">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 id={titleId} className="text-base font-bold tracking-tight text-slate-900">
              학교 지필평가 출제 보안(대외비) 준수 및 API 티어 확인
            </h1>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
              정기고사(중간·기말고사) 출제 원안지는 엄격한 보안 관리 대상입니다. 파일을 업로드하기 전에
              사용 중인 Gemini API 티어와 보안 수칙을 반드시 확인해 주세요.
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-4 space-y-3.5">
          {/* Warning Summary */}
          <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <ul className="space-y-1 leading-relaxed">
                <li>
                  <strong>무료 티어(Free Tier) API 키</strong>는 Google 서비스 개선에 입력 데이터가 활용될 수 있으므로{' '}
                  <strong>실제 정기고사 원안지 업로드를 금지</strong>합니다. (형성평가·모의평가·기출 변형 검토용)
                </li>
                <li>
                  실제 정기고사 사전 검토 시에는 <strong>데이터 미학습이 보장되는 Paid Tier(유료 결제)</strong> 또는
                  기관 승인 환경을 사용하고, <strong>로컬 상단 헤더 마스킹</strong>을 활성화하십시오.
                </li>
                <li>
                  본 앱은 모든 API 요청에 <code className="rounded bg-amber-100 px-1 py-0.5 text-[11px]">store: false</code>를
                  적용하며, 20MB 초과 업로드 파일은 상단 바에서 즉시 삭제할 수 있습니다.
                </li>
              </ul>
            </div>
          </div>

          {/* API Tier Selection */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-900">
              현재 사용 예정인 Gemini API 티어 선택
            </legend>
            <div className="space-y-1.5">
              {TIER_OPTIONS.map((option) => {
                const isSelected = selectedTier === option.value;
                return (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/60'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="api-tier"
                      value={option.value}
                      checked={isSelected}
                      onChange={() => setSelectedTier(option.value)}
                      className="mt-0.5 h-4 w-4 accent-blue-700"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">{option.label}</span>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            option.value === 'free'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {option.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">{option.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Mandatory Checkboxes */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-800">
              <input
                type="checkbox"
                checked={ackConfidential}
                onChange={(e) => {
                  setAckConfidential(e.target.checked);
                  if (cancelBlockedNotice) setCancelBlockedNotice(false);
                }}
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
                onChange={(e) => {
                  setAckLocalMasking(e.target.checked);
                  if (cancelBlockedNotice) setCancelBlockedNotice(false);
                }}
                className="mt-0.5 h-4 w-4 rounded accent-blue-700"
                data-testid="security-check-2"
              />
              <span>
                학교명·학년·출제교사명이 포함된 시험지 상단 헤더는 전송 전 브라우저 로컬 마스킹으로 제거하며, AI
                검토 결과는 최종 교사 교차 검토의 보조 자료로 활용함을 확인합니다.
              </span>
            </label>
          </div>

          <p
            id={blockNoticeId}
            role="status"
            className={`text-xs font-medium text-red-700 ${
              cancelBlockedNotice ? 'visible' : 'invisible'
            }`}
          >
            보안 수칙 2가지 항목에 모두 동의해야 출제 원안지 업로드 및 검토 기능을 이용할 수 있습니다.
          </p>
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
              aria-describedby={cancelBlockedNotice ? blockNoticeId : undefined}
              data-testid="security-confirm-btn"
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A5F] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162D4A] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {canSubmit ? (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>보안 수칙 확인 및 검토관 시작</span>
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
