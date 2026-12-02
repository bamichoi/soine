// biome-ignore-all lint/style/useNamingConvention: 단델리온 요청 본문 필드(snake_case)를 그대로 쓴다.
// 후속 평가 시작 본문 변환 (ADR-0023 3). 검사를 마친 브라우저 DTO(camelCase)에서 허용 필드만 골라
// 단델리온 본문(snake_case, 명세 FollowUpInput)을 새로 만든다. 브라우저 객체를 그대로 넘기지 않는다.
import type { CreateFollowUpDto, FollowUpMetricSuggestionDto } from './dto/follow-up-request.dto';

/** POST /follow-ups 본문. 키는 명세 FollowUpInput·FollowUpMetricInput과 같다. */
export function buildFollowUpInput(dto: CreateFollowUpDto) {
  const { metric } = dto;

  return {
    action_log_id: dto.actionLogId,
    background: dto.background,
    goal: dto.goal,
    metric: {
      aggregation: metric.aggregation,
      compare_before: metric.compareBefore === true,
      filters: (metric.filters ?? []).map((filter) => ({
        property: filter.property,
        value: filter.value,
      })),
      label: metric.label,
      object_type_id: metric.objectTypeId,
      property: metric.aggregation === 'count' ? null : (metric.property ?? null),
      time_property: metric.timeProperty ?? null,
    },
    observation_days: dto.observationDays,
    observation_interval: dto.observationInterval ?? 'none',
    target_value: dto.targetValue ?? null,
  };
}

/** POST /follow-ups/metric-suggestion 본문. 명세상 모르는 필드는 400이라 세 칸만 보낸다 */
export function buildMetricSuggestionInput(dto: FollowUpMetricSuggestionDto) {
  return { action_log_id: dto.actionLogId, background: dto.background, goal: dto.goal };
}
