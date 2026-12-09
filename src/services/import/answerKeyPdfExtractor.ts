import { z } from 'zod';
import type { BlueprintItemExpectation } from '../../types/examAudit';
import { DEFAULT_AUDIT_MODEL, callGeminiInteraction, parseJsonSafely } from '../gemini/geminiClient';
import { normalizeAnswerToken, normalizeItemNumber } from '../pdf/examMetaVerifier';
import { uint8ArrayToBase64 } from '../pdf/pdfHeaderMasker';
import type { ImportedBlueprintData } from './blueprintHwpxParser';

const ExtractedBlueprintZod = z.object({
  items: z.array(
    z.object({
      itemNumber: z.string(),
      expectedAnswer: z.string().optional(),
      expectedPoints: z.number().nonnegative().optional(),
      unitName: z.string().optional(),
      standardCode: z.string().optional(),
      expectedDifficulty: z.enum(['상', '중', '하']).optional(),
    })
  ),
});

const extractedBlueprintJsonSchema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemNumber: { type: 'string', description: '문항번호 (예: "1", "2", "서술형 1")' },
          expectedAnswer: { type: 'string', description: '정답 (객관식은 "1"~"5", 서답형은 답안)' },
          expectedPoints: { type: 'number', description: '배점 (예: 3.5, 4, 10)' },
          unitName: { type: 'string', description: '단원/영역명' },
          standardCode: { type: 'string', description: '성취기준 코드 및 내용' },
          expectedDifficulty: { type: 'string', enum: ['상', '중', '하'] },
        },
        required: ['itemNumber'],
      },
    },
  },
  required: ['items'],
};

/**
 * 정답표 또는 이원목적분류표 PDF/이미지를 Gemini Interactions API(thinking_level=minimal, store=false)로
 * 구조화 추출하여 정답표·성취기준 입력창과 배점 교차 검산기에 자동 연동합니다.
 */
export async function extractBlueprintFromPdfOrImage(
  file: File,
  apiKey: string,
  model = DEFAULT_AUDIT_MODEL
): Promise<ImportedBlueprintData> {
  if (!apiKey.trim()) {
    throw new Error(
      'PDF/이미지 정답표·이원목적분류표 자동 추출에는 Google AI Studio API 키가 필요합니다. (.hwpx / .csv 파일은 API 키 없이 즉시 파싱됩니다.)'
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const base64 = uint8ArrayToBase64(bytes);
  const isImage = file.type.startsWith('image/');

  const mediaBlock = isImage
    ? { type: 'image', data: base64, mime_type: file.type }
    : { type: 'document', data: base64, mime_type: 'application/pdf' };

  const res = await callGeminiInteraction({
    apiKey,
    model,
    thinkingLevel: 'minimal',
    jsonSchema: extractedBlueprintJsonSchema,
    systemInstruction:
      '당신은 대한민국 중·고등학교 지필평가 정답표 및 이원목적분류표 파서입니다. 표에서 문항번호, 정답(원문자 ①~⑤는 숫자 "1"~"5"로 변환), 배점, 단원명, 성취기준, 난이도(상/중/하)를 누락 없이 정확히 추출하십시오.',
    input: [
      {
        type: 'text',
        text: '첨부된 정답표 또는 이원목적분류표에서 모든 문항의 번호, 정답, 배점, 단원, 성취기준, 난이도를 JSON으로 추출해줘.',
      },
      mediaBlock,
    ],
  });

  const parsed = ExtractedBlueprintZod.parse(parseJsonSafely(res.outputText));
  const expectations: BlueprintItemExpectation[] = parsed.items.map((it) => ({
    itemNumber: normalizeItemNumber(it.itemNumber),
    expectedAnswer: it.expectedAnswer?.trim() ? normalizeAnswerToken(it.expectedAnswer) : undefined,
    expectedPoints:
      typeof it.expectedPoints === 'number' && it.expectedPoints > 0 ? it.expectedPoints : undefined,
    unitName: it.unitName?.trim() || undefined,
    standardCode: it.standardCode?.trim() || undefined,
    expectedDifficulty: it.expectedDifficulty,
  }));

  if (expectations.length === 0) {
    throw new Error('첨부된 PDF/이미지에서 정답표 또는 이원목적분류표 항목을 찾지 못했습니다.');
  }

  const answerLines = expectations
    .filter((e) => e.expectedAnswer)
    .map((e) => `${e.itemNumber}, ${e.expectedAnswer}`);

  const blueprintLines = expectations
    .filter((e) => e.unitName || e.standardCode)
    .map((e) => {
      const label = [e.unitName, e.standardCode].filter(Boolean).join(' · ');
      return `${e.itemNumber}번 (${e.expectedPoints != null ? `${e.expectedPoints}점` : '배점미기재'}${
        e.expectedDifficulty ? `, ${e.expectedDifficulty}` : ''
      }): ${label}`;
    });

  const detectedColumns = ['문항번호'];
  if (expectations.some((e) => e.expectedAnswer)) detectedColumns.push('정답');
  if (expectations.some((e) => e.expectedPoints !== undefined)) detectedColumns.push('배점');
  if (expectations.some((e) => e.standardCode || e.unitName)) detectedColumns.push('성취기준');

  return {
    expectations,
    generatedAnswerKeyText: answerLines.join('\n'),
    generatedBlueprintText: blueprintLines.join('\n'),
    detectedColumns,
    sourceKind: 'pdf',
  };
}
