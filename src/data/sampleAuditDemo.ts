import { PDFDocument } from 'pdf-lib';
import type { AuditSessionResult, ParsedExamItem } from '../types/examAudit';
import { verifyExamMetadata } from '../services/pdf/examMetaVerifier';

export const DEMO_ANSWER_KEY_TEXT = `1, 2
2, 4
3, 1
4, 2
5, 5
6, 3
7, 2
8, 4
서술형 1, 12
서술형 2, x = 5`;

export const DEMO_BLUEPRINT_TEXT = `[12수Ⅰ01-01] 거듭제곱과 거듭제곱근의 뜻을 알고, 그 성질을 이해한다.
[12수Ⅰ01-03] 로그의 뜻을 알고, 그 성질을 이해한다.
[12수Ⅰ01-04] 지수함수와 로그함수의 뜻을 알고 그래프를 그릴 수 있다.
[12수Ⅰ02-01] 일반각과 호도법의 뜻을 안다.
[12수Ⅰ02-02] 삼각함수의 뜻을 알고, 사인·코사인·탄젠트함수의 그래프를 그릴 수 있다.
[12수Ⅰ03-01] 수열의 뜻을 알고 등차·등비수열의 일반항과 합을 구할 수 있다.`;

const DEMO_PARSED_ITEMS: ParsedExamItem[] = [
  {
    itemNumber: '1',
    pageNumber: 1,
    itemType: '객관식',
    points: 8.5,
    stem: '실수 $a$에 대하여 $\\sqrt[3]{27} \\times 81^{\\frac{1}{4}}$의 값은?',
    choices: [
      { label: '1', text: '$6$' },
      { label: '2', text: '$9$' },
      { label: '3', text: '$12$' },
      { label: '4', text: '$18$' },
      { label: '5', text: '$27$' },
    ],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '2',
    pageNumber: 1,
    itemType: '객관식',
    points: 9.5,
    stem: '부등식 $2^{x-1} \\le 16$을 만족시키는 자연수 $x$의 갯수는?',
    choices: [
      { label: '1', text: '$2$' },
      { label: '2', text: '$3$' },
      { label: '3', text: '$4$' },
      { label: '4', text: '$5$' },
      { label: '5', text: '$6$' },
    ],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '3',
    pageNumber: 1,
    itemType: '객관식',
    points: 9.0,
    stem: '$\\log_3 18 - \\log_3 2$의 값은?',
    choices: [
      { label: '1', text: '$2$' },
      { label: '2', text: '$3$' },
      { label: '3', text: '$4$' },
      { label: '4', text: '$6$' },
      { label: '5', text: '$9$' },
    ],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '4',
    pageNumber: 2,
    itemType: '객관식',
    points: 10.5,
    stem: '방정식 $\\log_2(x-1) + \\log_2(x-3) = 3$을 만족시키는 실수 $x$의 값은?',
    choices: [
      { label: '1', text: '$4$' },
      { label: '2', text: '$5$' },
      { label: '3', text: '$6$' },
      { label: '4', text: '$\\log_2 32$' },
      { label: '5', text: '$7$' },
    ],
    conditions: '단, $x > 3$이다.',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '5',
    pageNumber: 2,
    itemType: '객관식',
    points: 10.0,
    stem: '함수 $y = 3^{x-2} + 1$의 그래프의 점근선의 방정식은?',
    choices: [
      { label: '1', text: '$y = -2$' },
      { label: '2', text: '$y = -1$' },
      { label: '3', text: '$y = 0$' },
      { label: '4', text: '$x = 2$' },
      { label: '5', text: '$y = 1$' },
    ],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '6',
    pageNumber: 2,
    itemType: '객관식',
    points: 10.5,
    stem: '첫째항이 $3$이고 공차가 $2$인 등차수열 $\\{a_n\\}$에 대하여 $\\sum_{k=1}^{6} a_k$의 값은?',
    choices: [
      { label: '1', text: '$36$' },
      { label: '2', text: '$40$' },
      { label: '3', text: '$42$' },
      { label: '4', text: '$48$' },
      { label: '5', text: '$54$' },
    ],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '7',
    pageNumber: 3,
    itemType: '객관식',
    points: 10.0,
    stem: '$\\sin\\theta = \\frac{3}{5}$이고 $\\theta$가 제2사분면의 각일 때, $\\cos\\theta$의 값은?',
    choices: [
      { label: '1', text: '$-\\frac{3}{4}$' },
      { label: '2', text: '$-\\frac{4}{5}$' },
      { label: '3', text: '$\\frac{4}{5}$' },
      { label: '4', text: '$\\frac{3}{4}$' },
      { label: '5', text: '$-\\frac{2}{5}$' },
    ],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '8',
    pageNumber: 3,
    itemType: '객관식',
    points: 10.0,
    stem: '그림과 같이 함수 $f(x) = a\\sin(bx) + c$의 최댓값이 $3$, 최솟값이 $-1$이고 주기가 $\\pi$일 때, $a + b + c$의 값을 구하시오.',
    choices: [
      { label: '1', text: '$3$' },
      { label: '2', text: '$4$' },
      { label: '3', text: '$4.5$' },
      { label: '4', text: '$5$' },
      { label: '5', text: '$6$' },
    ],
    conditions: '',
    figureDescription: '사인함수 그래프의 y축 최댓값 눈금이 4로 표기되어 있고, 최솟값 눈금은 -1로 표시됨.',
    hasVisualElement: true,
  },
  {
    itemNumber: '서술형 1',
    pageNumber: 3,
    itemType: '서술형',
    points: 10.0,
    stem: '수열 $\\{a_n\\}$이 $a_1 = 2$, $a_{n+1} = 2a_n$을 만족시킬 때, $\\lim_{n\\to\\infty} \\frac{a_{n+1} + 3^n}{3^{n+1} - a_n}$의 값을 구하고 그 과정을 서술하시오.',
    choices: [],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
  {
    itemNumber: '서술형 2',
    pageNumber: 3,
    itemType: '서술형',
    points: 10.0,
    stem: '지수방정식 $4^x - 6 \\cdot 2^x + 8 = 0$의 모든 실근의 합을 구하고 풀이 과정을 서술하시오.',
    choices: [],
    conditions: '',
    figureDescription: '',
    hasVisualElement: false,
  },
];

export function createDemoAuditResult(): AuditSessionResult {
  const teacherMap: Record<string, string> = {
    '1': '2',
    '2': '4',
    '3': '1',
    '4': '2',
    '5': '5',
    '6': '3',
    '7': '2',
    '8': '4',
    '서술형 1': '1/3',
    '서술형 2': '3',
  };

  // 총합 98.0점 (의도적으로 2.0점 부족 결함을 시연)
  const metaVerification = verifyExamMetadata(DEMO_PARSED_ITEMS, teacherMap);

  return {
    examTitle: '2026학년도 1학기 중간고사 수학Ⅰ (샘플 모의 원안지)',
    subject: '수학Ⅰ',
    grade: '고등학교 2학년',
    reviewerName: '이검토',
    authorName: '김출제',
    auditedAt: new Date().toISOString(),
    modelUsed: 'gemini-3.5-flash-lite (데모 프리뷰)',
    parsedItems: DEMO_PARSED_ITEMS,
    metaVerification,
    visualVerifiedPages: [3],
    isDemoData: true,
    audits: [
      {
        itemNumber: '4',
        pageNumber: 2,
        itemType: '객관식',
        points: 10.5,
        stem: DEMO_PARSED_ITEMS[3].stem,
        teacherAnswer: '2',
        aiDerivedAnswers: ['2', '4'],
        answerMatchStatus: 'MULTIPLE_ANSWERS',
        severity: 'CRITICAL',
        independentSolution:
          '로그의 성질에 의해 $\\log_2((x-1)(x-3)) = 3$이므로 $(x-1)(x-3) = 2^3 = 8$입니다.\n전개하면 $x^2 - 4x - 5 = 0 \\Rightarrow (x-5)(x+1) = 0$.\n진수 조건 $x > 3$에 의해 $x = 5$입니다.\n\n**선지별 검산:**\n- 보기 ②: $5$ (참)\n- 보기 ④: $\\log_2 32 = \\log_2 2^5 = 5$ (**참 — 보기 ②와 동일한 값!**)',
        codeVerificationLog: `[Python 검산 #1 실행 코드]
import sympy as sp
x = sp.Symbol('x', real=True)
sols = [s for s in sp.solve(sp.Eq((x-1)*(x-3), 8), x) if s > 3]
choices = {'1': 4, '2': 5, '3': 6, '4': sp.log(32, 2), '5': 7}
matches = [k for k, v in choices.items() if sp.simplify(v - sols[0]) == 0]
print("해:", sols, "정답 일치 보기:", matches)

[실행 출력]
해: [5] 정답 일치 보기: ['2', '4']`,
        issues: [
          {
            category: '복수정답 의심',
            severity: 'CRITICAL',
            description:
              '보기 ②($5$)와 보기 ④($\\log_2 32$)가 수학적으로 완전히 동일한 값($5$)이므로 복수정답이 성립합니다.',
            problematicSpan: '보기 ② 5 / 보기 ④ log_2 32',
            suggestedFix:
              '보기 ④를 $\\log_2 64$($=6$) 또는 $\\log_2 16$($=4$)이 아닌 비중복 값(예: $2\\log_2 6$ 또는 $\\log_2 48$)으로 교체하십시오.',
          },
        ],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ01-03] 로그의 뜻과 성질',
          outOfScopeRisk: false,
          estimatedDifficulty: '중',
        },
        resolved: false,
      },
      {
        itemNumber: '6',
        pageNumber: 2,
        itemType: '객관식',
        points: 10.5,
        stem: DEMO_PARSED_ITEMS[5].stem,
        teacherAnswer: '3',
        aiDerivedAnswers: ['4'],
        answerMatchStatus: 'MISMATCH',
        severity: 'CRITICAL',
        independentSolution:
          '첫째항 $a_1 = 3$, 공차 $d = 2$인 등차수열의 일반항은 $a_k = 3 + 2(k-1) = 2k + 1$입니다.\n제6항은 $a_6 = 13$이므로 첫째항부터 제6항까지의 합은\n$$S_6 = \\frac{6(3 + 13)}{2} = 3 \\times 16 = 48$$\n따라서 정답은 **④번($48$)**입니다. (출제자 정답표 ③번 $42$와 불일치)',
        codeVerificationLog: `[Python 검산 #2 실행 코드]
a1, d, n = 3, 2, 6
terms = [a1 + d * (k - 1) for k in range(1, n + 1)]
total = sum(terms)
print("수열 항:", terms, "합:", total)

[실행 출력]
수열 항: [3, 5, 7, 9, 11, 13] 합: 48`,
        issues: [
          {
            category: '정답 없음/불일치',
            severity: 'CRITICAL',
            description:
              '출제자 정답표는 ③번($42$)으로 기재되어 있으나, Python 검산 결과 정확한 합은 $48$(④번)입니다. 공차 계산 시 $a_6 = 11$로 오산한 것으로 추정됩니다.',
            problematicSpan: '출제자 정답: 3 (42) ≠ 검산 결과: 4 (48)',
            suggestedFix: '정답표를 ④번($48$)으로 정정하거나, 첫째항을 $2$로 수정($S_6 = 42$)하십시오.',
          },
        ],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ03-01] 등차수열의 일반항과 합',
          outOfScopeRisk: false,
          estimatedDifficulty: '중',
        },
        resolved: false,
      },
      {
        itemNumber: '8',
        pageNumber: 3,
        itemType: '객관식',
        points: 10.0,
        stem: DEMO_PARSED_ITEMS[7].stem,
        teacherAnswer: '4',
        aiDerivedAnswers: ['4'],
        answerMatchStatus: 'MATCH',
        severity: 'WARNING',
        independentSolution:
          '발문 기준 최댓값 $3$, 최솟값 $-1$이면 $|a| = \\frac{3-(-1)}{2} = 2$, $c = 1$이고 주기 $\\frac{2\\pi}{|b|} = \\pi$이므로 $|b| = 2$입니다.\n단, $a > 0, b > 0$ 조건이 누락되어 $a = -2$ 또는 $b = -2$도 가능하며, **첨부 그래프의 $y$축 최댓값 눈금이 $4$로 그려져 발문($3$)과 충돌**합니다.',
        codeVerificationLog: `[Python 검산 #3 실행 코드]
# 발문 기준: max=3, min=-1 -> a=2, c=1, period=pi -> b=2 => a+b+c = 5
# 그래프 기준: max=4, min=-1 -> a=2.5, c=1.5, b=2 => a+b+c = 6.0
print("발문 기준:", 2 + 2 + 1, "그래프 눈금 기준:", 2.5 + 2 + 1.5)

[실행 출력]
발문 기준: 5 그래프 눈금 기준: 6.0`,
        issues: [
          {
            category: '도표/그림 불일치',
            severity: 'WARNING',
            description:
              '발문에서는 최댓값이 $3$이라고 명시했으나, 시험지 그림의 $y$축 정점 눈금이 $4$로 표기되어 있어 응시자에게 혼선을 줍니다.',
            problematicSpan: '그림 y축 최댓값 눈금(4) ≠ 발문 최댓값(3)',
            suggestedFix: '그래프의 최댓값 눈금을 3으로 수정하십시오.',
          },
          {
            category: '조건 누락',
            severity: 'WARNING',
            description:
              '$a, b$의 부호 조건($a > 0, b > 0$)이 단서로 명시되지 않아 $a = -2, b = -2$인 경우 $a+b+c = -3$도 성립합니다.',
            problematicSpan: '단서 조건 누락',
            suggestedFix: '발문 끝에 "(단, $a > 0, b > 0$이다.)" 단서를 반드시 추가하십시오.',
          },
        ],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ02-02] 삼각함수의 그래프',
          outOfScopeRisk: false,
          estimatedDifficulty: '상',
        },
        visualImageAttached: true,
        resolved: false,
      },
      {
        itemNumber: '서술형 1',
        pageNumber: 3,
        itemType: '서술형',
        points: 10.0,
        stem: DEMO_PARSED_ITEMS[8].stem,
        teacherAnswer: '1/3',
        aiDerivedAnswers: ['1/3'],
        answerMatchStatus: 'MATCH',
        severity: 'WARNING',
        independentSolution:
          '점화식으로부터 $a_n = 2^n$입니다. 분모·분자를 $3^n$으로 나누면\n$$\\lim_{n\\to\\infty} \\frac{2 \\cdot (\\frac{2}{3})^n + 1}{3 - (\\frac{2}{3})^n} = \\frac{1}{3}$$\n수학적 계산은 정확하나 **수열의 극한($\\lim_{n\\to\\infty}$)은 「미적분」 교과 성취기준**에 해당합니다.',
        codeVerificationLog: null,
        issues: [
          {
            category: '교육과정 이탈',
            severity: 'WARNING',
            description:
              '「수학Ⅰ」 시험 범위에 선택과목 「미적분」의 수열의 극한($\\lim_{n\\to\\infty}$) 개념이 포함되어 선행 출제(공교육정상화법 위반) 소지가 있습니다.',
            problematicSpan: '$\\lim_{n\\to\\infty} \\frac{a_{n+1} + 3^n}{3^{n+1} - a_n}$',
            suggestedFix:
              '극한 대신 유한항의 합 $\\sum_{k=1}^{10} a_k$ 또는 특정 항 $a_{10}$을 구하는 문항으로 교체하십시오.',
          },
        ],
        curriculumAlignment: {
          matchedStandard: '[12미적01-01] 수열의 수렴과 발산 (범위 이탈)',
          outOfScopeRisk: true,
          outOfScopeReason: '수학Ⅰ 성취기준을 벗어나 미적분 교과의 수열의 극한 개념을 평가함',
          estimatedDifficulty: '상',
        },
        resolved: false,
      },
      {
        itemNumber: '2',
        pageNumber: 1,
        itemType: '객관식',
        points: 9.5,
        stem: DEMO_PARSED_ITEMS[1].stem,
        teacherAnswer: '4',
        aiDerivedAnswers: ['4'],
        answerMatchStatus: 'MATCH',
        severity: 'INFO',
        independentSolution:
          '$2^{x-1} \\le 2^4 \\Rightarrow x - 1 \\le 4 \\Rightarrow x \\le 5$. 자연수 $x$는 $1, 2, 3, 4, 5$로 총 $5$개(④번)입니다.',
        codeVerificationLog: null,
        issues: [
          {
            category: '오탈자/문법',
            severity: 'INFO',
            description: '한글 맞춤법상 "갯수"는 비표준어이며 "개수"가 표준어입니다.',
            problematicSpan: '자연수 $x$의 갯수는?',
            suggestedFix: '"자연수 $x$의 개수는?"으로 표기를 수정하십시오.',
          },
        ],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ01-04] 지수함수와 로그함수의 활용',
          outOfScopeRisk: false,
          estimatedDifficulty: '하',
        },
        resolved: false,
      },
      {
        itemNumber: '1',
        pageNumber: 1,
        itemType: '객관식',
        points: 8.5,
        stem: DEMO_PARSED_ITEMS[0].stem,
        teacherAnswer: '2',
        aiDerivedAnswers: ['2'],
        answerMatchStatus: 'MATCH',
        severity: 'PASS',
        independentSolution:
          '$\\sqrt[3]{27} = 3$, $81^{1/4} = (3^4)^{1/4} = 3$이므로 $3 \\times 3 = 9$(②번)입니다. 발문 및 선지 모두 명료합니다.',
        codeVerificationLog: null,
        issues: [],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ01-01] 거듭제곱과 거듭제곱근',
          outOfScopeRisk: false,
          estimatedDifficulty: '하',
        },
        resolved: false,
      },
      {
        itemNumber: '3',
        pageNumber: 1,
        itemType: '객관식',
        points: 9.0,
        stem: DEMO_PARSED_ITEMS[2].stem,
        teacherAnswer: '1',
        aiDerivedAnswers: ['1'],
        answerMatchStatus: 'MATCH',
        severity: 'PASS',
        independentSolution: '$\\log_3(18 / 2) = \\log_3 9 = 2$(①번)입니다.',
        codeVerificationLog: null,
        issues: [],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ01-03] 로그의 뜻과 성질',
          outOfScopeRisk: false,
          estimatedDifficulty: '하',
        },
        resolved: false,
      },
      {
        itemNumber: '5',
        pageNumber: 2,
        itemType: '객관식',
        points: 10.0,
        stem: DEMO_PARSED_ITEMS[4].stem,
        teacherAnswer: '5',
        aiDerivedAnswers: ['5'],
        answerMatchStatus: 'MATCH',
        severity: 'PASS',
        independentSolution:
          '$3^{x-2} > 0$이므로 $y > 1$. 따라서 점근선의 방정식은 $y = 1$(⑤번)입니다.',
        codeVerificationLog: null,
        issues: [],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ01-04] 지수함수의 그래프',
          outOfScopeRisk: false,
          estimatedDifficulty: '중',
        },
        resolved: false,
      },
      {
        itemNumber: '7',
        pageNumber: 3,
        itemType: '객관식',
        points: 10.0,
        stem: DEMO_PARSED_ITEMS[6].stem,
        teacherAnswer: '2',
        aiDerivedAnswers: ['2'],
        answerMatchStatus: 'MATCH',
        severity: 'PASS',
        independentSolution:
          '제2사분면에서 $\\cos\\theta < 0$이므로 $\\cos\\theta = -\\sqrt{1 - (3/5)^2} = -\\frac{4}{5}$(②번)입니다.',
        codeVerificationLog: null,
        issues: [],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ02-02] 삼각함수의 뜻과 성질',
          outOfScopeRisk: false,
          estimatedDifficulty: '중',
        },
        resolved: false,
      },
      {
        itemNumber: '서술형 2',
        pageNumber: 3,
        itemType: '서술형',
        points: 10.0,
        stem: DEMO_PARSED_ITEMS[9].stem,
        teacherAnswer: '3',
        aiDerivedAnswers: ['3'],
        answerMatchStatus: 'MATCH',
        severity: 'PASS',
        independentSolution:
          '$t = 2^x (t > 0)$로 치환하면 $t^2 - 6t + 8 = (t-2)(t-4) = 0$이므로 $2^x = 2$ 또는 $2^x = 4$, 즉 $x = 1$ 또는 $x = 2$입니다. 합은 $1 + 2 = 3$입니다.',
        codeVerificationLog: null,
        issues: [],
        curriculumAlignment: {
          matchedStandard: '[12수Ⅰ01-04] 지수방정식의 풀이',
          outOfScopeRisk: false,
          estimatedDifficulty: '중',
        },
        resolved: false,
      },
    ],
    blueprintReport: {
      overallComment:
        '전반적으로 「수학Ⅰ」 핵심 성취기준을 폭넓게 반영했으나, 4번(복수정답)과 6번(정답 불일치)의 치명적 결함 및 배점 총합 98.0점(-2.0점 부족) 수정이 최우선으로 필요합니다. 또한 서술형 1번은 「미적분」 교과의 수열의 극한을 포함하므로 출제 범위 정정이 필요합니다.',
      curriculumComplianceScore: 76,
      difficultyBalanceComment:
        '상 2문항(20.0점), 중 5문항(51.0점), 하 3문항(27.0점)으로 난이도 분포 자체는 양호하나 총점 100.0점 맞춤 조정이 필요합니다.',
      difficultyDistribution: {
        highCount: 2,
        mediumCount: 5,
        lowCount: 3,
        highPoints: 20,
        mediumPoints: 51,
        lowPoints: 27,
      },
      unitSummaries: [
        {
          unitName: 'Ⅰ. 지수함수와 로그함수',
          standardCode: '12수Ⅰ01-01 ~ 04',
          itemNumbers: ['1', '2', '3', '4', '5', '서술형 2'],
          totalPoints: 57.5,
          pointSharePercent: 58.7,
          difficultyBreakdown: { high: 0, medium: 3, low: 3 },
        },
        {
          unitName: 'Ⅱ. 삼각함수',
          standardCode: '12수Ⅰ02-02',
          itemNumbers: ['7', '8'],
          totalPoints: 20.0,
          pointSharePercent: 20.4,
          difficultyBreakdown: { high: 1, medium: 1, low: 0 },
        },
        {
          unitName: 'Ⅲ. 수열 (미적분 이탈 1문항 포함)',
          standardCode: '12수Ⅰ03-01 / 12미적01-01',
          itemNumbers: ['6', '서술형 1'],
          totalPoints: 20.5,
          pointSharePercent: 20.9,
          difficultyBreakdown: { high: 1, medium: 1, low: 0 },
        },
      ],
      outOfScopeAlerts: [
        {
          itemNumber: '서술형 1',
          reason: '「수학Ⅰ」 교육과정에 없는 수열의 극한(lim) 개념을 평가함 (「미적분」 선택과목 영역)',
          suggestion: '등비수열의 유한 합 S_10 또는 일반항 추론 문항으로 교체 권장',
        },
      ],
      missingStandards: ['[12수Ⅰ02-01] 일반각과 호도법의 뜻을 안다.'],
    },
  };
}

/**
 * 데모 체험용 3쪽 한국어 모의 지필평가 PDF를 브라우저 Canvas + pdf-lib으로 즉석 생성합니다.
 */
export async function generateDemoExamPdfFile(): Promise<File> {
  const pdf = await PDFDocument.create();
  const pageData = [
    {
      pageNum: 1,
      header: '○○고등학교 2026학년도 1학기 중간고사  |  제2학년 수학Ⅰ  |  출제: 김출제 교사',
      items: [
        '1. [8.5점] 실수 a에 대하여 ∛27 × 81^(1/4) 의 값은?',
        '   ① 6    ② 9    ③ 12    ④ 18    ⑤ 27',
        '',
        '2. [9.5점] 부등식 2^(x-1) ≤ 16 을 만족시키는 자연수 x의 갯수는?',
        '   ① 2    ② 3    ③ 4    ④ 5    ⑤ 6',
        '',
        '3. [9.0점] log_3(18) - log_3(2) 의 값은?',
        '   ① 2    ② 3    ③ 4    ④ 6    ⑤ 9',
      ],
    },
    {
      pageNum: 2,
      header: '제2학년 수학Ⅰ (2/3쪽) — 대외비 출제 원안지',
      items: [
        '4. [10.5점] 방정식 log_2(x-1) + log_2(x-3) = 3 을 만족시키는 실수 x의 값은?',
        '   (단, x > 3 이다.)',
        '   ① 4    ② 5    ③ 6    ④ log_2(32)    ⑤ 7',
        '',
        '5. [10.0점] 함수 y = 3^(x-2) + 1 의 그래프의 점근선의 방정식은?',
        '   ① y = -2   ② y = -1   ③ y = 0   ④ x = 2   ⑤ y = 1',
        '',
        '6. [10.5점] 첫째항이 3이고 공차가 2인 등차수열 {a_n}에 대하여',
        '   Σ(k=1..6) a_k 의 값은?',
        '   ① 36   ② 40   ③ 42   ④ 48   ⑤ 54',
      ],
    },
    {
      pageNum: 3,
      header: '제2학년 수학Ⅰ (3/3쪽) — 대외비 출제 원안지',
      items: [
        '7. [10.0점] sinθ = 3/5 이고 θ가 제2사분면의 각일 때, cosθ의 값은?',
        '   ① -3/4   ② -4/5   ③ 4/5   ④ 3/4   ⑤ -2/5',
        '',
        '8. [10.0점] 그림과 같이 함수 f(x) = a sin(bx) + c 의 최댓값이 3,',
        '   최솟값이 -1이고 주기가 π일 때, a + b + c 의 값을 구하시오.',
        '   [그래프 그림: y축 최댓값 눈금 = 4 (오표기), 최솟값 = -1]',
        '   ① 3    ② 4    ③ 4.5    ④ 5    ⑤ 6',
        '',
        '[서술형 1] (10.0점) a_1 = 2, a_(n+1) = 2a_n 일 때,',
        '   lim(n→∞) (a_(n+1) + 3^n) / (3^(n+1) - a_n) 의 값을 구하시오.',
        '',
        '[서술형 2] (10.0점) 지수방정식 4^x - 6·2^x + 8 = 0 의 모든 실근의 합을 구하시오.',
      ],
    },
  ];

  for (const pageInfo of pageData) {
    const canvas = document.createElement('canvas');
    canvas.width = 794;
    canvas.height = 1123;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 상단 시험지 헤더 (로컬 마스킹 시연 영역)
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(40, 36, 714, 92);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(40, 36, 714, 92);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pageInfo.header, 397, 86);

      ctx.font = '500 12px sans-serif';
      ctx.fillStyle = '#64748B';
      ctx.fillText('※ 상단 헤더는 로컬 Canvas 마스킹 옵션으로 전송 전 물리적 제거 가능', 397, 114);

      // 본문 문항 영역
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1E293B';
      ctx.font = '500 16px sans-serif';
      let y = 190;
      for (const line of pageInfo.items) {
        if (line.startsWith('[그래프 그림')) {
          ctx.strokeStyle = '#94A3B8';
          ctx.strokeRect(72, y - 16, 480, 74);
          ctx.fillStyle = '#B45309';
          ctx.font = '600 14px sans-serif';
          ctx.fillText(line, 88, y + 26);
          ctx.fillStyle = '#1E293B';
          ctx.font = '500 16px sans-serif';
          y += 88;
        } else {
          ctx.fillText(line, 60, y);
          y += line === '' ? 18 : 34;
        }
      }

      // 하단 쪽 번호
      ctx.fillStyle = '#64748B';
      ctx.font = '500 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`- ${pageInfo.pageNum} / 3 -`, 397, 1080);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      const bin = atob(dataUrl.split(',')[1]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);

      const jpg = await pdf.embedJpg(bytes);
      const pdfPage = pdf.addPage([595, 842]);
      pdfPage.drawImage(jpg, { x: 0, y: 0, width: 595, height: 842 });
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  const pdfBytes = await pdf.save();
  const safeCopy = new Uint8Array(pdfBytes.byteLength);
  safeCopy.set(pdfBytes);
  return new File([safeCopy], '샘플_수학I_중간고사_원안지.pdf', {
    type: 'application/pdf',
  });
}

/**
 * 1차 ↔ 2차 원안지 수정 비교(Diff) 체험용 1차 원안지 기준선 데이터
 * - 3번(치명 계산오류) & 5번(주의 발문모호) -> 현재 2차에서 해결됨(RESOLVED)
 * - 4번(복수정답) & 6번(정답 불일치) -> 2차에서도 미해결 잔존(PERSISTING)
 * - 8번(도표 불일치) -> 1차엔 정상이었으나 2차 도표 편집 중 신규 발생(NEW_ISSUE)
 */
export function createDemoBaselineAuditResult(): AuditSessionResult {
  const base = createDemoAuditResult();
  const baselineAudits = base.audits.map((audit) => {
    if (audit.itemNumber === '3') {
      return {
        ...audit,
        points: 7.0,
        teacherAnswer: '2',
        aiDerivedAnswers: ['1'],
        answerMatchStatus: 'MISMATCH' as const,
        severity: 'CRITICAL' as const,
        issues: [
          {
            category: '정답 없음/불일치' as const,
            severity: 'CRITICAL' as const,
            description: '1차 원안 정답표에 ②번(3)으로 오기입되어 있었으나 검산 결과 ①번(2)이 정답입니다.',
            problematicSpan: '출제자 정답: 2 ≠ 검산: 1',
            suggestedFix: '정답표를 ①번으로 정정하십시오.',
          },
        ],
      };
    }
    if (audit.itemNumber === '5') {
      return {
        ...audit,
        severity: 'WARNING' as const,
        issues: [
          {
            category: '발문 모호성' as const,
            severity: 'WARNING' as const,
            description: '1차 원안 발문에 "점근선"을 "직선"으로 모호하게 표기해 해석 여지가 있었습니다.',
            problematicSpan: '그래프의 직선의 방정식은?',
            suggestedFix: '"그래프의 점근선의 방정식은?"으로 명확히 수정하십시오.',
          },
        ],
      };
    }
    if (audit.itemNumber === '8') {
      return {
        ...audit,
        severity: 'PASS' as const,
        issues: [],
      };
    }
    return audit;
  });

  const baselineItems = base.parsedItems.map((it) =>
    it.itemNumber === '3' ? { ...it, points: 7.0 } : it
  );
  const teacherMap: Record<string, string> = {};
  baselineAudits.forEach((a) => {
    if (a.teacherAnswer) teacherMap[a.itemNumber] = a.teacherAnswer;
  });

  return {
    ...base,
    examTitle: '2026학년도 1학기 중간고사 수학Ⅰ (1차 원안지 기준선)',
    auditedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    parsedItems: baselineItems,
    audits: baselineAudits,
    metaVerification: verifyExamMetadata(baselineItems, teacherMap),
  };
}
