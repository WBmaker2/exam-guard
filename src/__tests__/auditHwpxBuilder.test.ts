import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createDemoAuditResult } from '../data/sampleAuditDemo';
import { HWPX_MIMETYPE, buildAuditReportHwpx } from '../services/hwpx/auditHwpxBuilder';
import { escapeXml } from '../services/hwpx/xmlEscape';

describe('auditHwpxBuilder (OWPML .hwpx 생성 검증)', () => {
  it('ZIP 최우선 엔트리로 mimetype을 무압축(STORE)으로 기록한다', async () => {
    const demo = createDemoAuditResult();
    const bytes = await buildAuditReportHwpx(demo);

    // ZIP Local File Header 검증:
    // Offset 0..3: PK\x03\x04
    // Offset 8..9: Compression Method (0 = STORE)
    // Offset 26..27: Filename Length (8 = "mimetype")
    // Offset 30..37: Filename ASCII "mimetype"
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    const compressionMethod = bytes[8] | (bytes[9] << 8);
    expect(compressionMethod).toBe(0); // STORE (무압축)

    const filenameLen = bytes[26] | (bytes[27] << 8);
    const firstFilename = new TextDecoder().decode(bytes.subarray(30, 30 + filenameLen));
    expect(firstFilename).toBe('mimetype');

    const zip = await JSZip.loadAsync(bytes);
    const mimeContent = await zip.file('mimetype')?.async('string');
    expect(mimeContent).toBe(HWPX_MIMETYPE);
    expect(zip.file('META-INF/container.xml')).not.toBeNull();
    expect(zip.file('Contents/content.hpf')).not.toBeNull();
    expect(zip.file('Contents/header.xml')).not.toBeNull();
    expect(zip.file('Contents/section0.xml')).not.toBeNull();
  });

  it('특수문자(<, >, &, 따옴표)와 수식이 안전하게 XML 이스케이프되어 유효한 XML을 생성한다', async () => {
    const demo = createDemoAuditResult();
    demo.examTitle = '수학Ⅰ <중간고사> & "검토본" \'1차\'';
    demo.audits[0].issues[0].description = '조건 x < 3 & x > 1 에서 "복수정답" 발생';

    const bytes = await buildAuditReportHwpx(demo);
    const zip = await JSZip.loadAsync(bytes);

    const sectionXml = await zip.file('Contents/section0.xml')!.async('string');
    const contentHpf = await zip.file('Contents/content.hpf')!.async('string');
    const headerXml = await zip.file('Contents/header.xml')!.async('string');

    // 공문 A4 여백(left/right=5669, top/bottom=4252) 포함 확인
    expect(sectionXml).toContain('left="5669" right="5669" top="4252" bottom="4252"');
    // XML 엔티티 이스케이프 확인
    expect(sectionXml).toContain('&lt;중간고사&gt; &amp; &quot;검토본&quot; &apos;1차&apos;');
    expect(sectionXml).toContain('x &lt; 3 &amp; x &gt; 1');

    // DOMParser로 모든 핵심 XML 파싱 무결성 검증
    const parser = new DOMParser();
    for (const xmlStr of [sectionXml, contentHpf, headerXml]) {
      const doc = parser.parseFromString(xmlStr, 'application/xml');
      expect(doc.querySelector('parsererror')).toBeNull();
    }

    // escapeXml 제어문자 제거 검증
    expect(escapeXml('A\u0000B<C>&D')).toBe('AB&lt;C&gt;&amp;D');
  });
});
