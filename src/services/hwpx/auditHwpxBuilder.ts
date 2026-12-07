import JSZip from 'jszip';
import type { AuditSessionResult } from '../../types/examAudit';
import { buildAuditSectionXml } from './templates/auditSectionXml';
import { buildContainerXml, buildManifestXml, buildVersionXml } from './templates/containerXml';
import { buildContentHpf } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';

export const HWPX_MIMETYPE = 'application/hwp+zip';

/**
 * OWPML(KS X 6101) 표준을 준수하는 '출제 원안지 검토 의견서.hwpx' 바이너리를 생성합니다.
 * - 최우선 엔트리로 `mimetype`을 무압축(STORE)으로 기록합니다.
 * - 모든 텍스트/수식/특수문자는 XML 엔티티 이스케이프 처리됩니다.
 */
export async function buildAuditReportHwpx(result: AuditSessionResult): Promise<Uint8Array> {
  const zip = new JSZip();

  // 1) mimetype 무압축(STORE) 최우선 기록 (OWPML/OCF 규격 필수)
  zip.file('mimetype', HWPX_MIMETYPE, { compression: 'STORE' });

  const title = `${result.examTitle || '지필평가'} 출제 원안지 검토 의견서`;
  const createdIso = result.auditedAt || new Date().toISOString();

  zip.file('version.xml', buildVersionXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', buildManifestXml(), { compression: 'DEFLATE' });
  zip.file('Contents/content.hpf', buildContentHpf(title, createdIso), { compression: 'DEFLATE' });
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file('Contents/section0.xml', buildAuditSectionXml(result), { compression: 'DEFLATE' });

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: HWPX_MIMETYPE,
  });
}

export async function downloadAuditReportHwpx(result: AuditSessionResult): Promise<void> {
  const bytes = await buildAuditReportHwpx(result);
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: HWPX_MIMETYPE });
  const safeTitle = (result.examTitle || '지필평가')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const filename = `${safeTitle}_출제_원안지_검토의견서.hwpx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
