'use client';

import { useState } from 'react';
import { ADMIN_SERVICE_LABELS, ADMIN_SERVICES, type AdminService } from '@/lib/admin-auth-api';
import { ERROR_BOX_CLASS_NAME, FOCUS_CLASS_NAME } from '@/lib/ui';

// 관리자별 '푸시 알림' 스위치 (ADR-0027 6-3, docs/design/web-push.md 4-3).
// 줄 전체가 스위치 하나이고, 누르면 바로 바꿔 그리고 저장한다. 실패하면 되돌린다.

const SWITCH_ROW_CLASS_NAME = `group flex h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 transition hover:bg-[var(--surface)] active:bg-[var(--line)]/50 disabled:cursor-default disabled:opacity-60 ${FOCUS_CLASS_NAME}`;
const SWITCH_TRACK_CLASS_NAME =
  'relative h-6 w-10 shrink-0 rounded-full bg-[var(--muted)]/40 transition-colors group-aria-checked:bg-[var(--brand)]';
const SWITCH_THUMB_CLASS_NAME =
  'absolute top-0.5 left-0.5 size-5 rounded-full bg-[var(--surface)] shadow-(--shadow-sm) transition-transform group-aria-checked:translate-x-4 motion-reduce:transition-none';

type PushServiceSwitchesProps = {
  /** 그 관리자의 권한 서비스. 이것만 줄로 그린다 */
  services: readonly AdminService[];
  /** 켠 서비스 */
  value: readonly AdminService[];
  /** 서비스 하나를 바꾼다. 실패하면 던진다 */
  onToggle: (service: AdminService, enabled: boolean) => Promise<void>;
  labelledBy: string;
};

export function PushServiceSwitches({
  services,
  value,
  onToggle,
  labelledBy,
}: PushServiceSwitchesProps) {
  // 누른 값을 저장이 끝나기 전에 먼저 그린다(낙관적). 끝나면 부모가 준 value로 돌아간다.
  const [pending, setPending] = useState<{ service: AdminService; enabled: boolean } | null>(null);
  const [hasError, setHasError] = useState(false);
  const rows = ADMIN_SERVICES.filter((service) => services.includes(service));

  async function toggle(service: AdminService, enabled: boolean) {
    setHasError(false);
    setPending({ enabled, service });

    try {
      await onToggle(service, enabled);
    } catch {
      setHasError(true);
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <ul
        aria-labelledby={labelledBy}
        className="flex flex-col gap-0.5 rounded-2xl bg-[var(--background)] p-1"
      >
        {rows.map((service) => {
          const isOn = pending?.service === service ? pending.enabled : value.includes(service);

          return (
            <li key={service}>
              <button
                aria-checked={isOn}
                className={SWITCH_ROW_CLASS_NAME}
                disabled={pending !== null}
                onClick={() => void toggle(service, !isOn)}
                role="switch"
                type="button"
              >
                <span className="text-[15px] font-semibold">{ADMIN_SERVICE_LABELS[service]}</span>
                <span aria-hidden="true" className={SWITCH_TRACK_CLASS_NAME}>
                  <span className={SWITCH_THUMB_CLASS_NAME} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {hasError ? (
        <p className={`mt-2 ${ERROR_BOX_CLASS_NAME}`} role="alert">
          바꾸지 못했어요. 다시 눌러 주세요.
        </p>
      ) : null}
    </>
  );
}
