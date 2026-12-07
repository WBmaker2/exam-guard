import { z } from 'zod';

/**
 * Stage 1: 원안지 PDF 문항 구조화 파싱 Zod 스키마 & JSON Schema
 */
export const ParsedExamChoiceZod = z.object({
  label: z.string(),
  text: z.string(),
});

export const ParsedExamItemZod = z.object({
  itemNumber: z.string(),
  pageNumber: z.number().int().min(1).default(1),
  itemType: z.enum(['객관식', '단답형', '서술형']).default('객관식'),
  points: z.number().nonnegative().default(0),
  stem: z.string(),
  choices: z.array(ParsedExamChoiceZod).default([]),
  conditions: z.string().default(''),
  figureDescription: z.string().default(''),
  hasVisualElement: z.boolean().default(false),
});

export const Stage1OutputZod = z.object({
  examTitleDetected: z.string().optional(),
  items: z.array(ParsedExamItemZod),
});

export const parsedExamItemsJsonSchema = {
  type: 'object',
  properties: {
    examTitleDetected: {
      type: 'string',
      description: '시험지에서 감지된 시험명 (마스킹된 경우 빈 문자열)',
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemNumber: {
            type: 'string',
            description: '문항 번호 (예: "1", "2", "서술형 1", "논술형 1")',
          },
          pageNumber: {
            type: 'integer',
            description: '문항이 위치한 PDF 페이지 번호 (1부터 시작)',
          },
          itemType: {
            type: 'string',
            enum: ['객관식', '단답형', '서술형'],
          },
          points: {
            type: 'number',
            description: '배점 (예: 3.5, 4, 5). 표기가 없으면 0',
          },
          stem: {
            type: 'string',
            description: '문항 발문 전체 (수식은 $...$ 또는 $$...$$ LaTeX 형식으로 보존)',
          },
          choices: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: '보기 번호 ("1", "2", "3", "4", "5")' },
                text: { type: 'string', description: '보기 내용 (LaTeX 보존)' },
              },
              required: ['label', 'text'],
            },
          },
          conditions: {
            type: 'string',
            description: '단서 조건 (예: "단, 중력가속도는 10 m/s^2이다.")',
          },
          figureDescription: {
            type: 'string',
            description: '그림·그래프·표의 수치 및 구조 상세 설명',
          },
          hasVisualElement: {
            type: 'boolean',
            description: '그림, 그래프, 도표 포함 여부',
          },
        },
        required: [
          'itemNumber',
          'pageNumber',
          'itemType',
          'points',
          'stem',
          'choices',
          'conditions',
          'figureDescription',
          'hasVisualElement',
        ],
      },
    },
  },
  required: ['items'],
};

/**
 * Stage 2: 블라인드 독립 풀이 & 코드 검산 Zod 스키마 & JSON Schema
 */
const IssueCategoryEnum = z.enum([
  '복수정답 의심',
  '정답 없음/불일치',
  '계산/수식 오류',
  '도표/그림 불일치',
  '발문 모호성',
  '조건 누락',
  '오탈자/문법',
  '교육과정 이탈',
  '기타',
]);

export const Stage2IssueZod = z.object({
  category: IssueCategoryEnum.catch('기타'),
  severity: z.enum(['CRITICAL', 'WARNING', 'INFO']).default('WARNING'),
  description: z.string(),
  problematicSpan: z.string().default(''),
  suggestedFix: z.string().default(''),
});

export const Stage2ItemAuditZod = z.object({
  itemNumber: z.string(),
  aiDerivedAnswers: z.array(z.string()).default([]),
  severity: z.enum(['CRITICAL', 'WARNING', 'INFO', 'PASS']).default('PASS'),
  independentSolution: z.string().default(''),
  codeVerificationSummary: z.string().nullable().default(null),
  issues: z.array(Stage2IssueZod).default([]),
});

export const Stage2OutputZod = z.object({
  audits: z.array(Stage2ItemAuditZod),
});

export const itemAuditResultJsonSchema = {
  type: 'object',
  properties: {
    audits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemNumber: { type: 'string' },
          aiDerivedAnswers: {
            type: 'array',
            items: { type: 'string' },
            description:
              '독립 풀이로 도출한 정답 후보 리스트. 객관식은 숫자 문자열("1"~"5"), 정답 없음이면 빈 배열 [], 복수정답이면 2개 이상(["2","4"]), 단답/서술형은 핵심 답안 문자열',
          },
          severity: {
            type: 'string',
            enum: ['CRITICAL', 'WARNING', 'INFO', 'PASS'],
          },
          independentSolution: {
            type: 'string',
            description: '단계별 독립 풀이 과정 (LaTeX 수식은 $...$ 사용, 선지별 참/거짓 판별 포함)',
          },
          codeVerificationSummary: {
            type: ['string', 'null'],
            description: 'Python code_execution으로 수행한 검산 요약 (수치 계산이 없었으면 null)',
          },
          issues: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                category: {
                  type: 'string',
                  enum: [
                    '복수정답 의심',
                    '정답 없음/불일치',
                    '계산/수식 오류',
                    '도표/그림 불일치',
                    '발문 모호성',
                    '조건 누락',
                    '오탈자/문법',
                    '교육과정 이탈',
                    '기타',
                  ],
                },
                severity: {
                  type: 'string',
                  enum: ['CRITICAL', 'WARNING', 'INFO'],
                },
                description: { type: 'string' },
                problematicSpan: { type: 'string' },
                suggestedFix: { type: 'string' },
              },
              required: ['category', 'severity', 'description', 'problematicSpan', 'suggestedFix'],
            },
          },
        },
        required: [
          'itemNumber',
          'aiDerivedAnswers',
          'severity',
          'independentSolution',
          'codeVerificationSummary',
          'issues',
        ],
      },
    },
  },
  required: ['audits'],
};

/**
 * Stage 3: 이원목적분류표·성취기준 정합성 검토 Zod 스키마 & JSON Schema
 */
export const Stage3ItemAlignmentZod = z.object({
  itemNumber: z.string(),
  matchedStandard: z.string().default('미분류'),
  outOfScopeRisk: z.boolean().default(false),
  outOfScopeReason: z.string().optional(),
  estimatedDifficulty: z.enum(['상', '중', '하']).default('중'),
});

export const Stage3OutputZod = z.object({
  overallComment: z.string(),
  curriculumComplianceScore: z.number().min(0).max(100).default(85),
  difficultyBalanceComment: z.string().default(''),
  unitSummaries: z
    .array(
      z.object({
        unitName: z.string(),
        standardCode: z.string().default(''),
        itemNumbers: z.array(z.string()).default([]),
        totalPoints: z.number().default(0),
        pointSharePercent: z.number().default(0),
        difficultyBreakdown: z
          .object({
            high: z.number().int().default(0),
            medium: z.number().int().default(0),
            low: z.number().int().default(0),
          })
          .default({ high: 0, medium: 0, low: 0 }),
      })
    )
    .default([]),
  outOfScopeAlerts: z
    .array(
      z.object({
        itemNumber: z.string(),
        reason: z.string(),
        suggestion: z.string(),
      })
    )
    .default([]),
  missingStandards: z.array(z.string()).default([]),
  itemAlignments: z.array(Stage3ItemAlignmentZod).default([]),
});

export const blueprintAnalysisJsonSchema = {
  type: 'object',
  properties: {
    overallComment: { type: 'string', description: '전체 시험지 출제 정합성 종합 소견' },
    curriculumComplianceScore: {
      type: 'number',
      description: '교육과정 및 성취기준 부합도 점수 (0~100)',
    },
    difficultyBalanceComment: { type: 'string', description: '난이도(상/중/하) 및 배점 균형 소견' },
    unitSummaries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          unitName: { type: 'string' },
          standardCode: { type: 'string' },
          itemNumbers: { type: 'array', items: { type: 'string' } },
          totalPoints: { type: 'number' },
          pointSharePercent: { type: 'number' },
          difficultyBreakdown: {
            type: 'object',
            properties: {
              high: { type: 'integer' },
              medium: { type: 'integer' },
              low: { type: 'integer' },
            },
            required: ['high', 'medium', 'low'],
          },
        },
        required: [
          'unitName',
          'standardCode',
          'itemNumbers',
          'totalPoints',
          'pointSharePercent',
          'difficultyBreakdown',
        ],
      },
    },
    outOfScopeAlerts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemNumber: { type: 'string' },
          reason: { type: 'string' },
          suggestion: { type: 'string' },
        },
        required: ['itemNumber', 'reason', 'suggestion'],
      },
    },
    missingStandards: {
      type: 'array',
      items: { type: 'string' },
      description: '제출된 이원목적분류표/성취기준 중 출제 문항이 누락된 항목',
    },
    itemAlignments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemNumber: { type: 'string' },
          matchedStandard: { type: 'string' },
          outOfScopeRisk: { type: 'boolean' },
          outOfScopeReason: { type: 'string' },
          estimatedDifficulty: { type: 'string', enum: ['상', '중', '하'] },
        },
        required: ['itemNumber', 'matchedStandard', 'outOfScopeRisk', 'estimatedDifficulty'],
      },
    },
  },
  required: [
    'overallComment',
    'curriculumComplianceScore',
    'difficultyBalanceComment',
    'unitSummaries',
    'outOfScopeAlerts',
    'missingStandards',
    'itemAlignments',
  ],
};
