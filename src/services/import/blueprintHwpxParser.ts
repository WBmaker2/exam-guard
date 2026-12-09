import JSZip from 'jszip';
import type { BlueprintItemExpectation, DifficultyLevel } from '../../types/examAudit';
import { normalizeAnswerToken, normalizeItemNumber } from '../pdf/examMetaVerifier';

export interface ImportedBlueprintData {
  expectations: BlueprintItemExpectation[];
  generatedAnswerKeyText: string;
  generatedBlueprintText: string;
  detectedColumns: string[];
  sourceKind: 'hwpx' | 'csv' | 'pdf';
}

interface ColumnMap {
  itemNumber: number;
  answer: number;
  points: number;
  unit: number;
  standard: number;
  difficulty: number;
}

function normalizeDifficulty(raw: string): DifficultyLevel | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  if (/^(상|고|어려움|high|h)$/i.test(t) || t.includes('상')) return '상';
  if (/^(하|저|쉬움|low|l)$/i.test(t) || t.includes('하')) return '하';
  if (/^(중|보통|medium|m)$/i.test(t) || t.includes('중')) return '중';
  return undefined;
}

function parsePointsNumber(raw: string): number | undefined {
  const cleaned = raw.replace(/점/g, '').replace(/,/g, '').trim();
  const match = cleaned.match(/\d+(?:\.\d+)?/);
  if (!match) return undefined;
  const val = Number(match[0]);
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

function detectHeaderColumns(cells: string[]): ColumnMap | null {
  const colMap: ColumnMap = {
    itemNumber: -1,
    answer: -1,
    points: -1,
    unit: -1,
    standard: -1,
    difficulty: -1,
  };

  cells.forEach((raw, idx) => {
    const label = raw.replace(/\s+/g, '').toLowerCase();
    if (colMap.itemNumber === -1 && /(문항번호|문항|번호|no\.?|item)/.test(label)) {
      colMap.itemNumber = idx;
    } else if (colMap.answer === -1 && /(정답|답안|모범답안|answer)/.test(label)) {
      colMap.answer = idx;
    } else if (colMap.points === -1 && /(배점|점수|points?)/.test(label)) {
      colMap.points = idx;
    } else if (colMap.standard === -1 && /(성취기준|평가요소|평가기준|행동영역|내용요소)/.test(label)) {
      colMap.standard = idx;
    } else if (colMap.unit === -1 && /(단원|영역|대단원|중단원|소단원|주제)/.test(label)) {
      colMap.unit = idx;
    } else if (colMap.difficulty === -1 && /(난이도|수준|난도|difficulty)/.test(label)) {
      colMap.difficulty = idx;
    }
  });

  // 최소한 문항번호 + (정답 또는 배점 또는 성취기준) 컬럼이 있어야 유효한 분류표/정답표 헤더로 인정
  const hasUsefulCol =
    colMap.answer !== -1 || colMap.points !== -1 || colMap.standard !== -1 || colMap.unit !== -1;
  if (colMap.itemNumber !== -1 && hasUsefulCol) {
    return colMap;
  }
  return null;
}

function isLikelyItemNumber(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned) return false;
  if (/^(합계|총계|소계|계|total|sum)/i.test(cleaned)) return false;
  return /^(?:문항\s*)?\d+\s*번?$/.test(cleaned) || /^(?:서술형|논술형|단답형)\s*\d+\s*번?$/.test(cleaned);
}

function buildImportResultFromExpectations(
  expectations: BlueprintItemExpectation[],
  detectedColumns: string[],
  sourceKind: 'hwpx' | 'csv' | 'pdf'
): ImportedBlueprintData {
  const answerLines: string[] = [];
  const blueprintLines: string[] = [];
  const seenStandards = new Set<string>();

  for (const exp of expectations) {
    if (exp.expectedAnswer) {
      answerLines.push(`${exp.itemNumber}, ${exp.expectedAnswer}`);
    }
    const stdParts = [exp.unitName, exp.standardCode].filter(Boolean).join(' · ');
    if (stdParts) {
      const line = `${exp.itemNumber}번 (${exp.expectedPoints != null ? `${exp.expectedPoints}점` : '배점미기재'}${
        exp.expectedDifficulty ? `, ${exp.expectedDifficulty}` : ''
      }): ${stdParts}`;
      if (!seenStandards.has(line)) {
        seenStandards.add(line);
        blueprintLines.push(line);
      }
    }
  }

  return {
    expectations,
    generatedAnswerKeyText: answerLines.join('\n'),
    generatedBlueprintText: blueprintLines.join('\n'),
    detectedColumns,
    sourceKind,
  };
}

function extractRowsFromMatrix(
  matrix: string[][],
  sourceKind: 'hwpx' | 'csv'
): ImportedBlueprintData {
  let headerRowIdx = -1;
  let colMap: ColumnMap | null = null;

  for (let r = 0; r < Math.min(matrix.length, 10); r += 1) {
    const detected = detectHeaderColumns(matrix[r]);
    if (detected) {
      headerRowIdx = r;
      colMap = detected;
      break;
    }
  }

  // 헤더가 없으면 2~3열 단순 CSV("1, 3, 4.5")로 추정
  if (!colMap) {
    colMap = {
      itemNumber: 0,
      answer: 1,
      points: matrix[0] && matrix[0].length >= 3 ? 2 : -1,
      unit: -1,
      standard: matrix[0] && matrix[0].length >= 4 ? 3 : -1,
      difficulty: matrix[0] && matrix[0].length >= 5 ? 4 : -1,
    };
    headerRowIdx = -1;
  }

  const detectedColumns: string[] = [];
  if (colMap.itemNumber !== -1) detectedColumns.push('문항번호');
  if (colMap.answer !== -1) detectedColumns.push('정답');
  if (colMap.points !== -1) detectedColumns.push('배점');
  if (colMap.unit !== -1) detectedColumns.push('단원');
  if (colMap.standard !== -1) detectedColumns.push('성취기준');
  if (colMap.difficulty !== -1) detectedColumns.push('난이도');

  const expectations: BlueprintItemExpectation[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const row = matrix[r];
    const rawItem = row[colMap.itemNumber] ?? '';
    if (!isLikelyItemNumber(rawItem)) continue;

    const itemNumber = normalizeItemNumber(rawItem);
    const rawAnswer = colMap.answer !== -1 ? (row[colMap.answer] ?? '') : '';
    const rawPoints = colMap.points !== -1 ? (row[colMap.points] ?? '') : '';
    const rawUnit = colMap.unit !== -1 ? (row[colMap.unit] ?? '').trim() : '';
    const rawStd = colMap.standard !== -1 ? (row[colMap.standard] ?? '').trim() : '';
    const rawDiff = colMap.difficulty !== -1 ? (row[colMap.difficulty] ?? '') : '';

    expectations.push({
      itemNumber,
      expectedAnswer: rawAnswer.trim() ? normalizeAnswerToken(rawAnswer) : undefined,
      expectedPoints: rawPoints ? parsePointsNumber(rawPoints) : undefined,
      unitName: rawUnit || undefined,
      standardCode: rawStd || undefined,
      expectedDifficulty: normalizeDifficulty(rawDiff),
    });
  }

  return buildImportResultFromExpectations(expectations, detectedColumns, sourceKind);
}

/**
 * OWPML (.hwpx) 이원목적분류표 / 정답표 파일에서 `<hp:tbl>` 표 데이터를 클라이언트에서 직접 추출합니다.
 */
export async function parseBlueprintHwpx(
  data: ArrayBuffer | Uint8Array
): Promise<ImportedBlueprintData> {
  const zip = await JSZip.loadAsync(data);
  const sectionPaths = Object.keys(zip.files)
    .filter((p) => /^Contents\/section\d+\.xml$/i.test(p))
    .sort();

  if (sectionPaths.length === 0) {
    throw new Error('유효한 HWPX 문서가 아닙니다. (Contents/section0.xml 누락)');
  }

  const parser = new DOMParser();
  let bestResult: ImportedBlueprintData | null = null;

  for (const secPath of sectionPaths) {
    const xmlStr = await zip.file(secPath)!.async('string');
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    if (doc.querySelector('parsererror')) {
      continue;
    }

    const tables = Array.from(doc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'tbl'
    );

    for (const tbl of tables) {
      const trs = Array.from(tbl.children).filter((el) => el.localName === 'tr');
      const matrix: string[][] = trs.map((tr) => {
        const tcs = Array.from(tr.children).filter((el) => el.localName === 'tc');
        return tcs.map((tc) => {
          const textNodes = Array.from(tc.getElementsByTagName('*')).filter(
            (n) => n.localName === 't'
          );
          return textNodes
            .map((n) => n.textContent ?? '')
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
        });
      });

      if (matrix.length < 2) continue;
      const candidate = extractRowsFromMatrix(matrix, 'hwpx');
      if (
        candidate.expectations.length > 0 &&
        (!bestResult || candidate.expectations.length > bestResult.expectations.length)
      ) {
        bestResult = candidate;
      }
    }
  }

  if (!bestResult || bestResult.expectations.length === 0) {
    throw new Error(
      'HWPX 파일에서 문항번호·정답·배점이 포함된 이원목적분류표(표)를 찾지 못했습니다.'
    );
  }

  return bestResult;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cols: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cols.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cols.push(current.trim());
  return cols;
}

/**
 * 구조화된 CSV/TSV 이원목적분류표·정답표 파싱
 */
export function parseStructuredBlueprintCsv(text: string): ImportedBlueprintData {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length === 0) {
    throw new Error('파일 내용이 비어 있습니다.');
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const matrix = lines.map((line) => splitCsvLine(line, delimiter));
  const result = extractRowsFromMatrix(matrix, 'csv');

  if (result.expectations.length === 0) {
    throw new Error('CSV/TSV 파일에서 유효한 문항 번호와 정답/배점 행을 찾지 못했습니다.');
  }
  return result;
}
