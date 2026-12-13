import type { ApiTier } from '../../types/examAudit';

export interface AuditCostEstimate {
  estimatedPages: number;
  estimatedItems: number;
  estimatedBatches: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedSecondsMin: number;
  estimatedSecondsMax: number;
  estimatedCostUsd: number;
  estimatedCostKrw: number;
  usesChunkedStage1: boolean;
  isFreeTier: boolean;
}

/**
 * 실행 전 파일 크기·예상 페이지·모델을 기반으로 예상 토큰과 소요 시간을 추정합니다. (무료 티어 전용)
 */
export function estimateAuditWorkload(params: {
  fileSizeBytes: number;
  pageCount?: number;
  itemCountHint?: number;
  model: string;
  apiTier: ApiTier;
  hasRubricText: boolean;
  autoDoubleCheckCritical: boolean;
  isHwpxSource?: boolean;
}): AuditCostEstimate {
  const estimatedPages =
    params.pageCount && params.pageCount > 0
      ? params.pageCount
      : params.isHwpxSource
        ? 4
        : Math.max(1, Math.min(24, Math.round(params.fileSizeBytes / (180 * 1024)) || 4));

  const estimatedItems =
    params.itemCountHint && params.itemCountHint > 0
      ? params.itemCountHint
      : Math.max(5, Math.min(40, estimatedPages * 5));

  const estimatedBatches = Math.max(1, Math.ceil(estimatedItems / 5));
  const usesChunkedStage1 = !params.isHwpxSource && estimatedPages > 8;

  // 보수적 토큰 추정 (페이지당 ~1,100 토큰 + 배치당 입력 ~2,200 / 출력+thinking ~3,800)
  const stage1Input = params.isHwpxSource ? 0 : estimatedPages * 1150 + 600;
  const stage1Output = params.isHwpxSource ? 0 : estimatedItems * 220;
  const stage2Input = estimatedBatches * 2400;
  const stage2Output = estimatedBatches * 3600;
  const stage3Input = estimatedItems * 140 + 1200;
  const stage3Output = 1800;
  const stage4Input = params.hasRubricText ? 2600 : 0;
  const stage4Output = params.hasRubricText ? 2400 : 0;
  const doubleCheckBonus = params.autoDoubleCheckCritical ? 4500 : 0;

  const estimatedInputTokens = stage1Input + stage2Input + stage3Input + stage4Input + Math.round(doubleCheckBonus * 0.4);
  const estimatedOutputTokens =
    stage1Output + stage2Output + stage3Output + stage4Output + Math.round(doubleCheckBonus * 0.6);

  // 무료 티어 전용(₩0)
  const isFreeTier = params.apiTier === 'free';
  const estimatedCostUsd = 0;
  const estimatedCostKrw = 0;

  const baseSec = (params.isHwpxSource ? 2 : usesChunkedStage1 ? estimatedPages * 1.4 : 6) + estimatedBatches * 5.5 + 5 + (params.hasRubricText ? 5 : 0);
  const estimatedSecondsMin = Math.max(6, Math.round(baseSec * 0.75));
  const estimatedSecondsMax = Math.max(estimatedSecondsMin + 6, Math.round(baseSec * 1.35));

  return {
    estimatedPages,
    estimatedItems,
    estimatedBatches,
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedSecondsMin,
    estimatedSecondsMax,
    estimatedCostUsd,
    estimatedCostKrw,
    usesChunkedStage1,
    isFreeTier,
  };
}
