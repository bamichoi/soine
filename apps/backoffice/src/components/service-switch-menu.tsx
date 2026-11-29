'use client';

import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { ADMIN_SERVICE_LABELS, ADMIN_SERVICES, type AdminService } from '@/lib/admin-auth-api';
import {
  POPUP_MENU_BUTTON_CLASS_NAME,
  POPUP_MENU_ITEM_CLASS_NAME,
  POPUP_MENU_PANEL_CLASS_NAME,
  usePopupMenu,
} from '@/lib/use-popup-menu';

type ServiceSwitchMenuProps = {
  /** 지금 보고 있는 서비스 */
  service: AdminService;
  /** 계정이 쓸 수 있는 서비스 */
  services: readonly AdminService[];
};

// 헤더 서비스 이름 옆의 서비스 전환 버튼과 메뉴 (ADR-0014 결정 7).
// 권한이 두 개 이상일 때만 보인다. 목록에는 지금 서비스를 빼고 권한 있는 다른 서비스만 둔다.
// 고르면 다시 로그인하지 않고 그 서비스의 첫 화면(/<service>)으로 간다(서비스마다 메뉴가 달라 하위 화면은 잇지 않는다).
// 모양·키보드 동작은 화면 모드 메뉴(ThemeMenu)와 같다.
export function ServiceSwitchMenu({ service, services }: ServiceSwitchMenuProps) {
  const router = useRouter();
  const otherServices = ADMIN_SERVICES.filter(
    (candidate) => candidate !== service && services.includes(candidate),
  );
  const menu = usePopupMenu(otherServices.length);

  if (otherServices.length === 0) {
    return null;
  }

  function choose(nextService: AdminService) {
    menu.close(false);
    router.push(`/${nextService}`);
  }

  return (
    <div className="relative" ref={menu.containerRef}>
      <button
        aria-controls={menu.isOpen ? menu.menuId : undefined}
        aria-expanded={menu.isOpen}
        aria-haspopup="menu"
        aria-label="서비스 전환"
        className={`${POPUP_MENU_BUTTON_CLASS_NAME} size-8`}
        onClick={() => (menu.isOpen ? menu.close(false) : menu.open())}
        onKeyDown={(event) => menu.handleButtonKeyDown(event)}
        ref={menu.buttonRef}
        title="서비스 전환"
        type="button"
      >
        <Icon className="size-4" name="chevron-down" />
      </button>

      {menu.isOpen ? (
        <div
          aria-label="서비스 전환"
          className={`${POPUP_MENU_PANEL_CLASS_NAME} left-0 w-40`}
          id={menu.menuId}
          onKeyDown={menu.handleMenuKeyDown}
          role="menu"
        >
          {otherServices.map((otherService, index) => (
            <button
              className={`${POPUP_MENU_ITEM_CLASS_NAME} text-[var(--muted)]`}
              key={otherService}
              onClick={() => choose(otherService)}
              ref={menu.setItemRef(index)}
              role="menuitem"
              tabIndex={-1}
              type="button"
            >
              {ADMIN_SERVICE_LABELS[otherService]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
