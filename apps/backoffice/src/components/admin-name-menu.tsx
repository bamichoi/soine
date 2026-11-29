'use client';

import { Icon } from '@/components/icon';
import {
  POPUP_MENU_BUTTON_CLASS_NAME,
  POPUP_MENU_ITEM_CLASS_NAME,
  POPUP_MENU_PANEL_CLASS_NAME,
  usePopupMenu,
} from '@/lib/use-popup-menu';

type AdminNameMenuProps = {
  adminName: string;
  onChangePassword: () => void;
};

// 넓은 화면 헤더의 관리자 이름. 누르면 '내 비밀번호 바꾸기' 메뉴가 열린다 (ADR-0015).
// 모양·키보드 동작은 화면 모드 메뉴(ThemeMenu)와 같다.
export function AdminNameMenu({ adminName, onChangePassword }: AdminNameMenuProps) {
  const menu = usePopupMenu(1);

  function choose() {
    menu.close(false);
    onChangePassword();
  }

  return (
    <div className="relative" ref={menu.containerRef}>
      <button
        aria-controls={menu.isOpen ? menu.menuId : undefined}
        aria-expanded={menu.isOpen}
        aria-haspopup="menu"
        aria-label={`${adminName} 계정 메뉴`}
        className={`${POPUP_MENU_BUTTON_CLASS_NAME} h-9 max-w-56 grid-flow-col gap-2 pr-2 pl-1 text-[13px] font-semibold`}
        onClick={() => (menu.isOpen ? menu.close(false) : menu.open())}
        onKeyDown={(event) => menu.handleButtonKeyDown(event)}
        ref={menu.buttonRef}
        type="button"
      >
        {/* 프로필 사진 자리: 사진 기능은 없고 이름 첫 글자만 보인다. */}
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-xs font-bold text-[var(--brand)]"
        >
          {Array.from(adminName.trim())[0] ?? '?'}
        </span>
        <span className="truncate">{adminName}</span>
        <Icon className="size-3.5 shrink-0" name="chevron-down" />
      </button>

      {menu.isOpen ? (
        <div
          aria-label="계정 메뉴"
          className={`${POPUP_MENU_PANEL_CLASS_NAME} right-0 w-48`}
          id={menu.menuId}
          onKeyDown={menu.handleMenuKeyDown}
          role="menu"
        >
          <button
            className={`${POPUP_MENU_ITEM_CLASS_NAME} text-[var(--muted)]`}
            onClick={choose}
            ref={menu.setItemRef(0)}
            role="menuitem"
            tabIndex={-1}
            type="button"
          >
            <Icon className="size-4 shrink-0" name="key" />내 비밀번호 바꾸기
          </button>
        </div>
      ) : null}
    </div>
  );
}
