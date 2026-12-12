import type { AuditSessionResult } from '../../types/examAudit';
import { parseSessionFromJson, serializeSessionToJson } from './sessionStorageService';

export interface EncryptedSessionEnvelope {
  app: 'exam-guard-encrypted';
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-GCM-256';
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  encryptedAt: string;
}

const PBKDF2_ITERATIONS = 100_000;

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    return globalThis.crypto;
  }
  throw new Error('이 브라우저는 Web Crypto API(AES-GCM 암호화)를 지원하지 않습니다.');
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const cryptoApi = getWebCrypto();
  const enc = new TextEncoder();
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const safeSalt = new Uint8Array(salt.byteLength);
  safeSalt.set(salt);

  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: safeSalt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * 검토 세션을 비밀번호 기반 AES-256-GCM으로 암호화하여 `.examguard.enc` JSON 문자열로 생성합니다.
 * (API 키는 직렬화 단계에서 원천 제외됩니다.)
 */
export async function encryptSessionToEnvelope(
  result: AuditSessionResult,
  passphrase: string
): Promise<string> {
  if (passphrase.trim().length < 4) {
    throw new Error('암호화 비밀번호는 4자 이상 입력해 주세요.');
  }

  const cryptoApi = getWebCrypto();
  const salt = cryptoApi.getRandomValues(new Uint8Array(16));
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);

  const plainJson = serializeSessionToJson(result);
  const plainBytes = new TextEncoder().encode(plainJson);
  const encryptedBuf = await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);

  const envelope: EncryptedSessionEnvelope = {
    app: 'exam-guard-encrypted',
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-GCM-256',
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encryptedBuf)),
    encryptedAt: new Date().toISOString(),
  };

  return JSON.stringify(envelope, null, 2);
}

export function isEncryptedSessionText(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as { app?: string };
    return parsed?.app === 'exam-guard-encrypted';
  } catch {
    return false;
  }
}

/**
 * `.examguard.enc` 암호화 파일을 비밀번호로 복호화한 뒤 Zod 스키마로 검증해 복원합니다.
 */
export async function decryptSessionFromEnvelope(
  envelopeText: string,
  passphrase: string
): Promise<AuditSessionResult> {
  let envelope: EncryptedSessionEnvelope;
  try {
    envelope = JSON.parse(envelopeText) as EncryptedSessionEnvelope;
  } catch {
    throw new Error('유효한 암호화 세션 파일(.examguard.enc)이 아닙니다.');
  }

  if (envelope?.app !== 'exam-guard-encrypted' || !envelope.ciphertextBase64) {
    throw new Error('ExamGuard 암호화 세션 형식이 아닙니다.');
  }

  const cryptoApi = getWebCrypto();
  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);

  const safeIv = new Uint8Array(iv.byteLength);
  safeIv.set(iv);
  const safeCipher = new Uint8Array(ciphertext.byteLength);
  safeCipher.set(ciphertext);

  const key = await deriveAesKey(passphrase, salt, envelope.iterations || PBKDF2_ITERATIONS);

  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await cryptoApi.subtle.decrypt(
      { name: 'AES-GCM', iv: safeIv },
      key,
      safeCipher
    );
  } catch {
    throw new Error('비밀번호가 일치하지 않거나 파일이 손상되어 복호화에 실패했습니다.');
  }

  const plainJson = new TextDecoder().decode(decryptedBuf);
  return parseSessionFromJson(plainJson);
}

export async function downloadEncryptedSession(
  result: AuditSessionResult,
  passphrase: string
): Promise<void> {
  const encJson = await encryptSessionToEnvelope(result, passphrase);
  const blob = new Blob([encJson], { type: 'application/octet-stream' });
  const safeTitle = (result.examTitle || '지필평가')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeTitle}_암호화검토세션.examguard.enc`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
