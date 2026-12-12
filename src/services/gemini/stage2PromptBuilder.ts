import type { ExamSetupConfig, ParsedExamItem, SubjectProfileId } from '../../types/examAudit';
import { SUBJECT_PROFILES, inferSubjectProfile } from './subjectProfiles';

/**
 * Stage 2 멀티모달 입력 블록 생성기 (순수 함수):
 * - 교과별 특화 검토 프로필(수리·과학 / 국어 / 영어 / 사회·역사 / 정보·기타)의 검증 규칙을 자동 주입합니다.
 * - 배치 내 도표·그림 문항(hasVisualElement=true) 또는 강제 첨부(단일 문항 재검산) 시
 *   해당 페이지의 마스킹된 원안지 이미지를 함께 첨부합니다.
 * - 사용자가 PDF에서 특정 도표/그래프 영역만 수동 확대 크롭(croppedRoiBase64)한 경우
 *   고해상도 ROI 이미지를 최우선으로 함께 첨부합니다.
 * - 출제자 정답표는 의도적으로 포함하지 않아 블라인드 독립 풀이를 보장합니다.
 */
export function buildStage2MultimodalInput(
  batch: ParsedExamItem[],
  config: Pick<ExamSetupConfig, 'subject' | 'grade'> & { subjectProfile?: SubjectProfileId },
  pageImages: Record<number, string>,
  options?: {
    forceAttachPageImages?: boolean;
    customInstruction?: string;
    croppedRoiBase64?: string;
  }
): {
  input: string | Array<Record<string, unknown>>;
  attachedPages: number[];
  hasCroppedRoi: boolean;
  profileUsed: SubjectProfileId;
} {
  const profileId = config.subjectProfile ?? inferSubjectProfile(config.subject);
  const profile = SUBJECT_PROFILES[profileId];

  const targetPages = Array.from(
    new Set(
      batch
        .filter((item) => options?.forceAttachPageImages || item.hasVisualElement)
        .map((item) => item.pageNumber)
        .filter((pageNum) => Boolean(pageImages[pageNum]))
    )
  ).sort((a, b) => a - b);

  const hasCroppedRoi = Boolean(options?.croppedRoiBase64?.trim());

  const visualGuideParts: string[] = [];
  if (targetPages.length > 0) {
    visualGuideParts.push(
      `첨부된 마스킹 원안지 이미지(${targetPages.map((p) => `${p}쪽`).join(', ')})를 직접 판독하여 그래프 축·눈금·도형 길이·표 수치가 발문 및 보기와 불일치하는지 반드시 교차 검증해줘.`
    );
  }
  if (hasCroppedRoi) {
    visualGuideParts.push(
      '검토 교사가 직접 확대 크롭한 고해상도 도표·그래프 ROI 이미지가 함께 첨부되었으니, 미세한 축 눈금·기호·정점 좌표를 정밀 판독해 오류 여부를 진단해줘.'
    );
  }

  const visualGuide =
    visualGuideParts.length > 0 ? `\n5. ${visualGuideParts.join(' ')}` : '';

  const customBlock = options?.customInstruction?.trim()
    ? `\n\n[검토 교사 추가 정밀 확인 요청]\n${options.customInstruction.trim()}`
    : '';

  const promptText = `교과: ${config.subject} (${config.grade}) · 검토 프로필: ${profile.label}
아래 ${batch.length}개 문항을 출제자의 정답을 모르는 상태에서 독립적으로 풀이하고 검증해줘.

[교과 특화 집중 검증 규칙]
${profile.stage2Rules}

[공통 필수 검증 절차]
1. 객관식 선지 1~5를 각각 참/거짓 판별하여 '복수정답 가능성' 또는 '정답 없음' 여부를 진단해줘.
2. 발문의 중의적 표현, 조건 누락, 오탈자, 문법 오류를 찾아 심각도(CRITICAL/WARNING/INFO)로 분류하고 구체적인 수정 제안(suggestedFix)을 작성해줘.
3. independentSolution에는 LaTeX 수식($...$)을 사용해 단계별 풀이를 명확히 작성해줘.${visualGuide}${customBlock}

검토 대상 문항 JSON:
${JSON.stringify(batch)}`;

  if (targetPages.length === 0 && !hasCroppedRoi) {
    return { input: promptText, attachedPages: [], hasCroppedRoi: false, profileUsed: profileId };
  }

  const blocks: Array<Record<string, unknown>> = [{ type: 'text', text: promptText }];

  if (hasCroppedRoi && options?.croppedRoiBase64) {
    blocks.push({
      type: 'text',
      text: '[검토 교사 수동 크롭 고해상도 도표·그래프 영역(ROI) — 최우선 정밀 판독 대상]',
    });
    blocks.push({
      type: 'image',
      data: options.croppedRoiBase64,
      mime_type: 'image/jpeg',
    });
  }

  for (const pageNum of targetPages) {
    blocks.push({
      type: 'text',
      text: `[참고 원안지 ${pageNum}쪽 전체 이미지 — 도표·그래프·그림 수치 교차 판독용 (보안 마스킹 적용됨)]`,
    });
    blocks.push({
      type: 'image',
      data: pageImages[pageNum],
      mime_type: 'image/jpeg',
    });
  }

  return { input: blocks, attachedPages: targetPages, hasCroppedRoi, profileUsed: profileId };
}
