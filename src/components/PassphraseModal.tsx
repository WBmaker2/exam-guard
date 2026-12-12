import { useEffect, useId, useRef, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';

interface PassphraseModalProps {
  mode: 'encrypt' | 'decrypt' | null;
  fileName?: string;
  error?: string | null;
  onSubmit: (passphrase: string) => void;
  onCancel: () => void;
}

export function PassphraseModal({
  mode,
  fileName,
  error,
  onSubmit,
  onCancel,
}: PassphraseModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [passphrase, setPassphrase] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (mode && !dialog.open) {
      setPassphrase('');
      dialog.showModal();
    } else if (!mode && dialog.open) {
      dialog.close();
    }
  }, [mode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (passphrase.trim().length < 4) return;
    onSubmit(passphrase);
  };

  return (
    <dialog
      ref={dialogRef}
      className="eg-modal w-full max-w-md"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1E3A5F] text-white">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="text-base font-bold text-slate-900">
              {mode === 'encrypt'
                ? '검토 세션 AES-256 암호화 저장 (.examguard.enc)'
                : '암호화된 검토 세션 복호화 (.examguard.enc)'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              {mode === 'encrypt'
                ? '동료 교사에게 메신저·업무포털로 안전하게 공유할 수 있도록 비밀번호(4자 이상)로 세션을 암호화합니다.'
                : `${fileName || '선택한 파일'}을 복호화할 비밀번호를 입력해 주세요.`}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="enc-passphrase-input" className="block text-xs font-semibold text-slate-700 mb-1">
            비밀번호 (4자 이상)
          </label>
          <input
            id="enc-passphrase-input"
            type="password"
            autoFocus
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="비밀번호 입력"
            data-testid="passphrase-input"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
          {error && <p className="mt-1.5 text-xs font-medium text-red-700">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={passphrase.trim().length < 4}
            data-testid="passphrase-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4A] disabled:bg-slate-300 disabled:text-slate-500"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mode === 'encrypt' ? '암호화 파일 다운로드' : '복호화하여 열기'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
