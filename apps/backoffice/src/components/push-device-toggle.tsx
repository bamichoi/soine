'use client';

import { type Ref, useId } from 'react';
import { Icon } from '@/components/icon';
import type { PushDeviceState } from '@/lib/admin-push';
import { FOCUS_CLASS_NAME } from '@/lib/ui';
import { POPUP_MENU_ITEM_CLASS_NAME } from '@/lib/use-popup-menu';
import { type PushToggleError, usePushDevice } from '@/lib/use-push-device';

// '이 기기 푸시 알림' 스위치 한 줄 (ADR-0027 6-3, docs/design/web-push.md 3절).
// 넓은 화면은 헤더 내 이름 메뉴 안(menuitemcheckbox), 좁은 화면은 서랍 아래 내 이름 칸(switch).
// 켜기 = 권한 요청 + 구독 저장, 끄기 = 구독 해제. 바꿀 수 없는 상태는 비활성 + 짧은 안내 한 줄.

const TRACK_CLASS_NAME =
  'relative h-5 w-8 shrink-0 rounded-full bg-[var(--muted)]/40 transition-colors group-aria-checked:bg-[var(--brand)]';
const THUMB_CLASS_NAME =
  'absolute top-0.5 left-0.5 size-4 rounded-full bg-[var(--surface)] shadow-(--shadow-sm) transition-transform group-aria-checked:translate-x-3 motion-reduce:transition-none';

// 비활성은 aria-disabled로 둔다: 메뉴 안에서 화살표로 지나가며 안내 문구를 읽을 수 있게.
const DISABLED_CLASS_NAME = 'aria-disabled:cursor-default aria-disabled:opacity-60';

const ROW_CLASS_NAMES = {
  drawer: `group flex h-11 w-full cursor-pointer items-center gap-2 rounded-xl bg-[var(--background)] px-3 text-sm font-semibold transition hover:bg-[var(--line)]/40 ${DISABLED_CLASS_NAME} ${FOCUS_CLASS_NAME}`,
  menu: `group ${POPUP_MENU_ITEM_CLASS_NAME} text-[var(--muted)] ${DISABLED_CLASS_NAME}`,
} as const;

const ERROR_TEXTS: Record<PushToggleError, string> = {
  'disable-failed': '끄지 못했어요. 다시 눌러 주세요.',
  dismissed: '허용하지 않아서 켜지 않았어요.',
  'enable-failed': '켜지 못했어요. 다시 눌러 주세요.',
  limit: '기기는 10대까지 켤 수 있어요.',
};

function describeHint(device: PushDeviceState): string | null {
  switch (device.kind) {
    case 'blocked':
      return '브라우저 설정에서 알림을 허용해 주세요.';
    case 'ios-install':
      return '홈 화면에 추가한 앱에서 켤 수 있어요.';
    case 'unsupported':
      return '이 브라우저는 푸시를 지원하지 않아요.';
    case 'unavailable':
      return '아직 푸시를 쓸 수 없어요.';
    case 'load-error':
      return device.loggedOut ? '다시 로그인해 주세요.' : '상태를 확인하지 못했어요.';
    default:
      return null;
  }
}

type PushDeviceToggleProps = {
  variant: 'menu' | 'drawer';
  /** 메뉴·서랍이 열려 있을 때만 상태를 확인한다 */
  active: boolean;
  /** 메뉴 키보드 이동(usePopupMenu)에 등록할 ref */
  buttonRef?: Ref<HTMLButtonElement>;
};

export function PushDeviceToggle({ variant, active, buttonRef }: PushDeviceToggleProps) {
  const hintId = useId();
  const { canToggle, device, error, toggle } = usePushDevice(active);
  const isOn = device.kind === 'on';
  const hint = error ? ERROR_TEXTS[error] : describeHint(device);
  const isMenu = variant === 'menu';
  const textClassName = isMenu ? 'px-2.5' : 'px-1';

  const content = (
    <>
      <Icon className="size-4 shrink-0" name="bell" />
      <span className="min-w-0 flex-1 truncate text-left">이 기기 푸시 알림</span>
      <span aria-hidden="true" className={TRACK_CLASS_NAME}>
        <span className={THUMB_CLASS_NAME} />
      </span>
    </>
  );
  const describedBy = hint ? hintId : undefined;

  return (
    <>
      {isMenu ? (
        <button
          aria-checked={isOn}
          aria-describedby={describedBy}
          aria-disabled={!canToggle}
          className={ROW_CLASS_NAMES.menu}
          onClick={toggle}
          ref={buttonRef}
          role="menuitemcheckbox"
          tabIndex={-1}
          type="button"
        >
          {content}
        </button>
      ) : (
        <button
          aria-checked={isOn}
          aria-describedby={describedBy}
          aria-disabled={!canToggle}
          className={ROW_CLASS_NAMES.drawer}
          onClick={toggle}
          ref={buttonRef}
          role="switch"
          type="button"
        >
          {content}
        </button>
      )}
      {hint ? (
        <p
          className={`${textClassName} pt-0.5 pb-1.5 text-xs leading-relaxed break-keep ${error ? 'text-[var(--error)]' : 'text-[var(--muted)]'}`}
          id={hintId}
          role={error ? 'alert' : undefined}
        >
          {hint}
        </p>
      ) : null}
    </>
  );
}
