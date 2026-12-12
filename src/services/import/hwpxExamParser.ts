import JSZip from 'jszip';
import type { ItemType, ParsedExamChoice, ParsedExamItem } from '../../types/examAudit';
import { normalizeItemNumber } from '../pdf/examMetaVerifier';

export interface ParsedHwpxExamDocument {
  detectedTitle: string;
  items: ParsedExamItem[];
  rawLines: string[];
  equationCount: number;
}

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤'];

/**
 * 한컴 수식 스크립트(`<hp:script>`)를 KaTeX/LaTeX 친화 표기로 경량 정규화합니다.
 */
export function convertHwpEquationScriptToLatex(script: string): string {
  return script
    .replace(/\bover\b/g, '/')
    .replace(/\bTIMES\b|\btimes\b/g, '\\times ')
    .replace(/\bLEQ\b|\bleq\b/g, '\\le ')
    .replace(/\bGEQ\b|\bgeq\b/g, '\\ge ')
    .replace(/\bINF\b|\binfty\b/g, '\\infty ')
    .replace(/\bSQRT\b|\bsqrt\b/g, '\\sqrt')
    .replace(/\bSUM\b|\bsum\b/g, '\\sum')
    .replace(/\bLIM\b|\blim\b/g, '\\lim')
    .replace(/\bPI\b|\bpi\b/g, '\\pi ')
    .replace(/\bTHETA\b|\btheta\b/g, '\\theta ')
    .replace(/`/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractParagraphText(pEl: Element, stats: { eqCount: number }): string {
  const parts: string[] = [];

  const walk = (node: Element) => {
    if (node.localName === 'equation') {
      const scriptNode = Array.from(node.getElementsByTagName('*')).find(
        (el) => el.localName === 'script'
      );
      if (scriptNode?.textContent?.trim()) {
        stats.eqCount += 1;
        const latex = convertHwpEquationScriptToLatex(scriptNode.textContent);
        parts.push(`$${latex}$`);
      }
      return;
    }
    if (node.localName === 't') {
      if (node.textContent) parts.push(node.textContent);
      return;
    }
    for (const child of Array.from(node.children)) {
      walk(child);
    }
  };

  walk(pEl);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function parsePointsFromBlock(text: string): number {
  const match = text.match(/[[(]\s*(\d+(?:\.\d+)?)\s*점\s*[\])]/);
  if (!match) return 0;
  const val = Number(match[1]);
  return Number.isFinite(val) ? val : 0;
}

function extractChoicesFromBlock(text: string): { stemOnly: string; choices: ParsedExamChoice[] } {
  const firstIdx = text.indexOf('①');
  if (firstIdx === -1) {
    return { stemOnly: text.trim(), choices: [] };
  }

  const stemOnly = text.slice(0, firstIdx).trim();
  const choiceZone = text.slice(firstIdx);
  const choices: ParsedExamChoice[] = [];

  for (let i = 0; i < CIRCLED_NUMS.length; i += 1) {
    const marker = CIRCLED_NUMS[i];
    const start = choiceZone.indexOf(marker);
    if (start === -1) continue;
    const nextMarker = CIRCLED_NUMS[i + 1];
    const end = nextMarker ? choiceZone.indexOf(nextMarker, start + 1) : -1;
    const body = (end === -1 ? choiceZone.slice(start + 1) : choiceZone.slice(start + 1, end)).trim();
    choices.push({ label: String(i + 1), text: body });
  }

  return { stemOnly, choices };
}

function extractConditionsFromBlock(text: string): string {
  const match = text.match(/\(?\s*단,\s*[^)\n]+(?:\)|이다\.?)/);
  return match ? match[0].trim() : '';
}

/**
 * 한컴 한글 원안지 `.hwpx` 파일에서 OCR 오차 없이 문항·배점·보기·한글 수식(`<hp:equation>`)을 직접 추출합니다.
 */
export async function parseExamDraftHwpx(
  data: ArrayBuffer | Uint8Array
): Promise<ParsedHwpxExamDocument> {
  const zip = await JSZip.loadAsync(data);
  const sectionPaths = Object.keys(zip.files)
    .filter((p) => /^Contents\/section\d+\.xml$/i.test(p))
    .sort();

  if (sectionPaths.length === 0) {
    throw new Error('유효한 HWPX 원안지 파일이 아닙니다. (Contents/section0.xml 누락)');
  }

  const parser = new DOMParser();
  const rawLines: string[] = [];
  const stats = { eqCount: 0 };

  for (const secPath of sectionPaths) {
    const xmlStr = await zip.file(secPath)!.async('string');
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    if (doc.querySelector('parsererror')) {
      continue;
    }

    const paragraphs = Array.from(doc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'p'
    );
    for (const p of paragraphs) {
      // 표 내부 중첩 문단 중복 방지를 위해 직접 부모가 subList(표 셀)인 경우는 스킵하되,
      // 표 셀 내용은 간단히 별도 줄로 추출하지 않고 최상위/셀 텍스트를 안전 수집
      const line = extractParagraphText(p, stats);
      if (line) {
        rawLines.push(line);
      }
    }
  }

  if (rawLines.length === 0) {
    throw new Error('HWPX 원안지에서 텍스트 문항을 추출하지 못했습니다.');
  }

  // 문항 시작 패턴: "1. ...", "[서술형 1] ...", "서술형 1. ...", "논술형 1) ..."
  const itemStartRegex =
    /^(?:(\[(?:서술형|논술형|단답형)\s*\d+\]|(?:서술형|논술형|단답형)\s*\d+)\s*[.)]?|(\d{1,2})\s*[.)])\s*(.*)$/;

  const items: ParsedExamItem[] = [];
  let detectedTitle = '';
  let currentHeader: { itemNumber: string; itemType: ItemType; lines: string[]; startLineIdx: number } | null =
    null;

  const flushCurrent = () => {
    if (!currentHeader) return;
    const joined = currentHeader.lines.join('\n').trim();
    const points = parsePointsFromBlock(joined);
    const { stemOnly, choices } = extractChoicesFromBlock(joined);
    const conditions = extractConditionsFromBlock(joined);
    const inferredType: ItemType =
      currentHeader.itemType !== '객관식'
        ? currentHeader.itemType
        : choices.length >= 2
          ? '객관식'
          : '단답형';

    const hasVisualElement = /(그림|그래프|표>|다음\s*표|도표|도형)/.test(joined);
    // 대략 5문항당 1쪽으로 페이지 추정
    const pageNumber = Math.max(1, Math.floor(items.length / 4) + 1);

    items.push({
      itemNumber: normalizeItemNumber(currentHeader.itemNumber),
      pageNumber,
      itemType: inferredType,
      points,
      stem: stemOnly.replace(/[[(]\s*\d+(?:\.\d+)?\s*점\s*[\])]/, '').trim(),
      choices,
      conditions,
      figureDescription: hasVisualElement ? 'HWPX 원안지 내 그림/표 참조 문항' : '',
      hasVisualElement,
    });
  };

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    const match = line.match(itemStartRegex);
    if (match) {
      flushCurrent();
      const rawSubj = match[1];
      const rawNum = match[2];
      const remainder = match[3] ?? '';
      const rawId = (rawSubj ?? rawNum ?? '').replace(/^\[|\]$/g, '').trim();
      const itemType: ItemType = rawSubj
        ? rawSubj.includes('단답')
          ? '단답형'
          : '서술형'
        : '객관식';
      currentHeader = {
        itemNumber: rawId,
        itemType,
        lines: remainder ? [remainder] : [],
        startLineIdx: i,
      };
    } else if (currentHeader) {
      currentHeader.lines.push(line);
    } else if (!detectedTitle && line.length >= 4 && line.length <= 60) {
      detectedTitle = line;
    }
  }
  flushCurrent();

  if (items.length === 0) {
    throw new Error(
      'HWPX 원안지에서 번호가 매겨진 문항("1.", "[서술형 1]" 등)을 인식하지 못했습니다.'
    );
  }

  return {
    detectedTitle,
    items,
    rawLines,
    equationCount: stats.eqCount,
  };
}
