/**
 * XML 1.0 안전 문자열 이스케이프:
 * - 특수문자(&, <, >, ", ')를 XML 엔티티로 치환
 * - XML 1.0에서 금지된 제어 문자(0x00~0x08, 0x0B, 0x0C, 0x0E~0x1F)를 제거
 */
export function escapeXml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // eslint-disable-next-line no-control-regex
  const cleaned = str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
