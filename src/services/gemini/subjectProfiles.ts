import type { SubjectProfileId } from '../../types/examAudit';

export interface SubjectProfileSpec {
  id: SubjectProfileId;
  label: string;
  shortLabel: string;
  description: string;
  enableCodeExecution: boolean;
  stage2Rules: string;
}

export const SUBJECT_PROFILES: Record<SubjectProfileId, SubjectProfileSpec> = {
  stem: {
    id: 'stem',
    label: '수리·과학 (수학·물리·화학·생명·지구)',
    shortLabel: '수리·과학',
    description: 'Python code_execution 실제 연산 검산, 단위 환산, 정의역·진수 조건, 도표 눈금 대조 집중',
    enableCodeExecution: true,
    stage2Rules: `- 수치 계산, 방정식, 확률, 미적분, 물리·화학 단위 환산, 그래프 수치 확인이 필요한 문항은 반드시 Python code_execution으로 직접 계산 검증해줘.
- 진수 조건, 분모≠0, 양수/정수 조건, 유효숫자, 단위 표기 누락으로 복수정답이나 무해가 생기지 않는지 정밀 점검해줘.
- 보기 선지 간 동치 수식(예: $5$와 $\\log_2 32$)으로 인한 숨은 복수정답을 철저히 색출해줘.`,
  },
  korean: {
    id: 'korean',
    label: '국어 (문학·독서·화법과 작문·언어와 매체)',
    shortLabel: '국어',
    description: '지문↔선지 근거 문장 대조, 부정 발문 강조 누락, 중의적 해석·어문규정 오류 집중',
    enableCodeExecution: false,
    stage2Rules: `- 각 객관식 선지가 제시된 지문 또는 <보기>의 어떤 문장에 근거해 참/거짓인지 근거 문장을 인용해 판별해줘.
- "적절하지 않은 것은?", "옳지 않은 것은?" 같은 부정 발문에서 강조(밑줄/굵게) 누락이나 이중 부정으로 인한 오독 위험을 점검해줘.
- 문학 해석·비문학 추론 선지에서 '항상/반드시/모두' 같은 극단적 한정어 때문에 복수정답 논란이 생길 여지가 있는지 진단하고, 한글 맞춤법·표준어 오탈자를 색출해줘.`,
  },
  english: {
    id: 'english',
    label: '영어 (독해·어법·어휘·듣기 대본)',
    shortLabel: '영어',
    description: '선지 간 의미 중복(복수정답), 어법 예외 허용 여부, 교육과정 어휘 이탈 및 스펠링 오류 집중',
    enableCodeExecution: false,
    stage2Rules: `- 빈칸 추론·요지·제목 문항에서 정답 외 오답 선지가 문맥상 유의어·확장 해석으로 복수정답 논란이 될 가능성을 엄격히 평가해줘.
- 어법성 판단 문항에서 현대 영어(미국/영국 표준) 기준으로 복수 허용되는 구문(예: 관계대명사 that/which, 가정법 was/were 등)이 오답으로 처리되지 않았는지 점검해줘.
- 지문·선지의 영문 철자 오타, 문장부호 오류, 해당 학년 교육과정 대비 과도한 대학 수준 어휘(주석 미제공) 여부를 확인해줘.`,
  },
  social: {
    id: 'social',
    label: '사회·역사 (한국사·통합사회·경제·정치와 법·지리)',
    shortLabel: '사회·역사',
    description: '연대·사료·법령 사실 검증, 통계 도표 수치 연산, 가치 편향·논란 표현 점검 집중',
    enableCodeExecution: true,
    stage2Rules: `- 역사적 사건 연대·인물·조약, 헌법·법률 조항, 지리·경제 통계 수치의 최신 사실 정합성을 검증해줘.
- 경제·사회문화 도표 분석 문항(비율, 증감률, 소득분배 지표 등)은 반드시 Python code_execution으로 실제 수치를 계산 검산해줘.
- 특정 정치·사회적 가치 판단이 개입되어 복수 해석이 가능한 발문이나, "옳지 않은 것" 부정 발문 혼선 여부를 점검해줘.`,
  },
  general: {
    id: 'general',
    label: '정보·기술·예체능·기타 교과',
    shortLabel: '정보·기타',
    description: '코드 실행 결과 검산, 논리적 정합성, 발문 명료성 및 오탈자 전반 점검',
    enableCodeExecution: true,
    stage2Rules: `- 알고리즘·프로그래밍·자료구조·진법 변환 등 실행·계산이 가능한 문항은 Python code_execution으로 직접 실행해 출력값을 검산해줘.
- 객관식 선지 1~5의 참/거짓을 각각 판별해 복수정답 또는 정답 없음 가능성을 진단하고, 발문 모호성·조건 누락·오탈자를 지적해줘.`,
  },
};

/**
 * 사용자가 입력한 교과명 텍스트로부터 가장 적합한 교과별 검토 프로필을 자동 추론합니다.
 */
export function inferSubjectProfile(subject: string): SubjectProfileId {
  const s = subject.replace(/\s+/g, '').toLowerCase();
  if (/(영어|english|영문|영독|회화)/.test(s)) return 'english';
  if (/(국어|문학|독서|화법|작문|언어와매체|고전|한문)/.test(s)) return 'korean';
  if (/(사회|역사|한국사|세계사|동아시아|지리|윤리|사상|정치|법|경제|사회문화)/.test(s)) {
    return 'social';
  }
  if (/(수학|미적|기하|확률|통계|과학|물리|화학|생명|생물|지구|공학)/.test(s)) {
    return 'stem';
  }
  return 'general';
}
