import { Icon } from '@/components/icon';
import { StatusBadge } from '@/components/status-badge';
import { ADMIN_SERVICE_LABELS, ADMIN_SERVICES, type AdminService } from '@/lib/admin-auth-api';
import { chipClassName, TAG_CLASS_NAME } from '@/lib/ui';

// 계정 메뉴 화면 공용 조각 (ADR-0015). 초이돌상·굿플레이스 계정 화면이 같이 쓴다.

/**
 * 서비스 권한 태그 목록 (누를 수 없음). pushServices를 넘기면 태그마다 푸시를 받는지 종 모양으로 보인다
 * (받음: 종, 안 받음: 줄 그은 종. 모양이 달라 색만으로 구분하지 않는다, ADR-0027).
 */
export function AccountServiceTags({
  services,
  pushServices,
}: {
  services: readonly AdminService[];
  pushServices?: readonly AdminService[];
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {services.map((service) => {
        const isPushOn = pushServices?.includes(service) ?? false;

        return (
          <span className={pushServices ? `${TAG_CLASS_NAME} gap-1` : TAG_CLASS_NAME} key={service}>
            {ADMIN_SERVICE_LABELS[service]}
            {pushServices ? (
              <>
                <Icon
                  className={`size-3 ${isPushOn ? 'text-[var(--brand)]' : 'text-[var(--muted)]/70'}`}
                  name={isPushOn ? 'bell' : 'bell-off'}
                />
                <span className="sr-only">{isPushOn ? ', 푸시 받음' : ', 푸시 안 받음'}</span>
              </>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

/** '나' 태그 (내 계정 표시) */
export function SelfTag() {
  return (
    <span className="inline-flex h-[22px] shrink-0 cursor-default items-center rounded-md bg-[var(--brand-soft)] px-2 text-xs font-semibold whitespace-nowrap text-[var(--brand)] select-none">
      나
    </span>
  );
}

/** 잠금 상태 배지. 잠기지 않았으면 '사용 중' */
export function AccountLockBadge({ locked }: { locked: boolean }) {
  return locked ? (
    <StatusBadge label="잠김" tone="idle" />
  ) : (
    <StatusBadge label="사용 중" tone="done" />
  );
}

type ServiceToggleProps = {
  value: readonly AdminService[];
  onChange: (next: AdminService[]) => void;
  /** 끌 수 없는 서비스 (내 계정의 지금 서비스). 이유는 disabledReason으로 */
  lockedService?: AdminService | null;
  disabled?: boolean;
  /** 흰 카드 안이면 card */
  place?: 'page' | 'card';
  /** 보조기기 이름 */
  label?: string;
};

/**
 * 서비스 권한 고르기: 서비스마다 켜고 끄는 칩. 하나만 남으면 그 칩은 끌 수 없다(권한 0개 방지).
 * 실제 규칙(하나 이상, 내 지금 서비스 못 빼기)은 백엔드가 강제한다.
 */
export function ServiceToggle({
  value,
  onChange,
  lockedService = null,
  disabled = false,
  place = 'card',
  label = '서비스 권한',
}: ServiceToggleProps) {
  function toggle(service: AdminService) {
    const next = value.includes(service)
      ? value.filter((item) => item !== service)
      : [...value, service];
    onChange(ADMIN_SERVICES.filter((item) => next.includes(item)));
  }

  return (
    <fieldset aria-label={label} className="m-0 flex flex-wrap gap-2 border-0 p-0">
      {ADMIN_SERVICES.map((service) => {
        const isOn = value.includes(service);
        const cannotTurnOff = isOn && (value.length === 1 || service === lockedService);

        return (
          <button
            aria-pressed={isOn}
            className={`${chipClassName(isOn, place)} gap-1.5 disabled:cursor-not-allowed disabled:opacity-60`}
            disabled={disabled || cannotTurnOff}
            key={service}
            onClick={() => toggle(service)}
            title={
              cannotTurnOff
                ? service === lockedService
                  ? '지금 보고 있는 서비스라 내 계정에서는 뺄 수 없습니다.'
                  : '서비스 권한은 하나 이상 있어야 합니다.'
                : undefined
            }
            type="button"
          >
            {isOn ? <Icon className="size-3.5" name="check" /> : null}
            {ADMIN_SERVICE_LABELS[service]}
          </button>
        );
      })}
    </fieldset>
  );
}
