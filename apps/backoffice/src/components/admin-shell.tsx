'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { AdminNameMenu } from '@/components/admin-name-menu';
import { GuideHelpPanel } from '@/components/guide-help';
import { Icon } from '@/components/icon';
import { MyPasswordDialog } from '@/components/my-password-dialog';
import { NotificationBell } from '@/components/notification-bell';
import { PushDeviceToggle } from '@/components/push-device-toggle';
import { ServiceSwitchMenu } from '@/components/service-switch-menu';
import { ThemeMenu, ThemeSegment } from '@/components/theme-menu';
import { GUIDE_FIRST_SLUG, guideHref, isGuidePath } from '@/content/guide/registry';
import { ADMIN_SERVICE_LABELS, type AdminService } from '@/lib/admin-auth-api';
import { ADMIN_MENU_GROUPS, type AdminMenuGroup, type AdminMenuItem } from '@/lib/admin-menu';
import { ADMIN_NOTIFICATION_SERVICES } from '@/lib/admin-notifications';
import { GuideHelpContext, useGuideHelpState } from '@/lib/guide-help-state';
import { FOCUS_CLASS_NAME, SMALL_BUTTON_CLASS_NAME, TEXT_BUTTON_CLASS_NAME } from '@/lib/ui';

type AdminShellProps = {
  service: AdminService;
  /** 계정이 쓸 수 있는 서비스. 두 개 이상이면 헤더에 서비스 전환 버튼이 보인다. */
  services: AdminService[];
  adminId: string;
  adminName: string;
  menuItems: AdminMenuItem[];
  isLoggingOut: boolean;
  onLogout: () => void;
  children: ReactNode;
};

function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// 헤더·메뉴 클래스 (docs/design/goodplace-style-guide.md 5절, 시안 docs/design/goodplace-shell.html).
// 회색 페이지 바탕에 녹이고, 고른 메뉴 하나만 흰 알약으로 띄운다.
const ui = {
  // 회색 페이지 바탕에 녹인다(선·흰 바탕 없음). 모바일 56px, 데스크톱 64px.
  header:
    'sticky top-0 z-20 flex h-14 items-center justify-between gap-3 bg-[var(--background)] pr-2 pl-4 md:h-16 md:pr-8 md:pl-6',
  logoutIcon: 'size-3.5 text-[var(--muted)]',
  openButton: `grid size-10 shrink-0 cursor-pointer place-items-center rounded-[10px] text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)] active:bg-[var(--line)]/70 aria-expanded:bg-[var(--surface)] aria-expanded:text-[var(--foreground)] md:hidden ${FOCUS_CLASS_NAME}`,
  drawerIcon: 'size-[22px]',
  // 모바일은 오른쪽 서랍(회색 바탕, 왼쪽 모서리 20), 데스크톱은 바탕·오른쪽 선 없는 사이드 메뉴.
  aside:
    'fixed inset-y-0 right-0 z-40 flex w-72 max-w-[85vw] flex-col rounded-l-[20px] bg-[var(--background)] shadow-(--shadow-pop) transition-[translate,visibility] duration-200 md:visible md:sticky md:top-16 md:right-auto md:bottom-auto md:z-auto md:h-[calc(100vh-4rem)] md:w-60 md:max-w-none md:shrink-0 md:translate-x-0 md:rounded-none md:shadow-none md:transition-none',
  drawerHead: 'flex h-14 items-center justify-between pr-2 pl-5 md:hidden',
  drawerBrand: 'text-lg font-extrabold tracking-[-0.02em] text-[var(--brand)]',
  closeButton: `grid size-10 shrink-0 cursor-pointer place-items-center rounded-[10px] text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)] active:bg-[var(--line)]/70 ${FOCUS_CLASS_NAME}`,
  // 사용 설명서 입구를 메뉴 맨 아래로 민다(docs/design/backoffice-guide.md 5절). 좁은 화면에서는 관리자 칸 바로 위.
  nav: 'flex flex-1 flex-col overflow-y-auto px-3 py-1 md:pt-2 md:pb-4',
  guideEntry: 'mt-auto pt-3',
  poweredBy: 'mt-3 items-center gap-1.5 px-6 text-xs font-medium text-[var(--muted)]/80 md:px-3',
  poweredByLogo: 'h-5 w-auto [filter:var(--logo-on-background-filter)]',
  menuList: 'flex flex-col gap-0.5',
  // 서랍에서는 48px, 데스크톱에서는 44px.
  menuLink: `group flex h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] transition md:h-11 ${FOCUS_CLASS_NAME}`,
  menuLinkActive: 'bg-[var(--surface)] font-bold text-[var(--foreground)] shadow-(--shadow-xs)',
  // 묶음 안 메뉴는 조금 들여 쓴다.
  menuLinkNested: 'pl-6',
  menuLinkInactive:
    'font-semibold text-[var(--muted)] hover:bg-[var(--surface)]/60 hover:text-[var(--foreground)] active:bg-[var(--line)]/50',
  menuIconActive: 'size-5 shrink-0 text-[var(--brand)]',
  menuIconInactive:
    'size-5 shrink-0 text-[var(--muted)]/70 transition group-hover:text-[var(--muted)]',
};

type MenuEntry =
  | { kind: 'item'; item: AdminMenuItem }
  | { kind: 'group'; group: AdminMenuGroup; items: AdminMenuItem[] };

/** 같은 묶음(group) 메뉴를 하나로 모은다. 묶음은 첫 메뉴 자리에 놓인다. 숨긴 메뉴(hidden)는 뺀다. */
function groupMenuItems(items: AdminMenuItem[]): MenuEntry[] {
  const entries: MenuEntry[] = [];

  for (const item of items) {
    if (item.hidden) {
      continue;
    }

    if (!item.group) {
      entries.push({ item, kind: 'item' });
      continue;
    }

    const existing = entries.find(
      (entry): entry is Extract<MenuEntry, { kind: 'group' }> =>
        entry.kind === 'group' && entry.group === item.group,
    );

    if (existing) {
      existing.items.push(item);
    } else {
      entries.push({ group: item.group, items: [item], kind: 'group' });
    }
  }

  return entries;
}

function MenuLink({
  item,
  pathname,
  onNavigate,
  nested = false,
}: {
  item: AdminMenuItem;
  pathname: string;
  onNavigate: () => void;
  nested?: boolean;
}) {
  const isActive = isActivePath(pathname, item.href);

  return (
    <Link
      aria-current={isActive ? 'page' : undefined}
      className={`${ui.menuLink} ${nested ? ui.menuLinkNested : ''} ${isActive ? ui.menuLinkActive : ui.menuLinkInactive}`}
      href={item.href}
      onClick={onNavigate}
    >
      <Icon className={isActive ? ui.menuIconActive : ui.menuIconInactive} name={item.icon} />
      {item.label}
    </Link>
  );
}

/** 접었다 펴는 메뉴 묶음. 기본은 접힘, 그 안의 화면에 있으면 펼친다. */
function MenuGroup({
  group,
  items,
  pathname,
  onNavigate,
}: {
  group: AdminMenuGroup;
  items: AdminMenuItem[];
  pathname: string;
  onNavigate: () => void;
}) {
  const listId = useId();
  const hasActive = items.some((item) => isActivePath(pathname, item.href));
  const [isOpen, setIsOpen] = useState(hasActive);
  const { icon, label } = ADMIN_MENU_GROUPS[group];

  // 묶음 안 화면으로 옮겨 오면(주소 직접 입력, 다른 링크) 펼친다. 접는 건 사람이 한다.
  useEffect(() => {
    if (hasActive) {
      setIsOpen(true);
    }
  }, [hasActive]);

  return (
    <li>
      <button
        aria-controls={listId}
        aria-expanded={isOpen}
        className={`${ui.menuLink} w-full ${ui.menuLinkInactive}`}
        onClick={() => setIsOpen((current) => !current)}
        type="button"
      >
        <Icon className={hasActive ? ui.menuIconActive : ui.menuIconInactive} name={icon} />
        {label}
        <Icon
          className={`ml-auto size-4 shrink-0 text-[var(--muted)]/70 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          name="chevron-down"
        />
      </button>
      <ul className={`${ui.menuList} mt-0.5`} hidden={!isOpen} id={listId}>
        {items.map((item) => (
          <li key={item.href}>
            <MenuLink item={item} nested onNavigate={onNavigate} pathname={pathname} />
          </li>
        ))}
      </ul>
    </li>
  );
}

// 메뉴 아래 "powered by Dandelion" 표시. 보이는 위치는 className(hidden·md:flex 등)으로 정한다.
function PoweredBy({ className }: { className: string }) {
  return (
    <p className={`${ui.poweredBy} ${className}`}>
      <span>powered by</span>
      <Image
        alt="Dandelion"
        className={ui.poweredByLogo}
        height={128}
        src="/images/dandelion-logo.png"
        width={464}
      />
    </p>
  );
}

// 백오피스 공통 레이아웃.
// 맨 위 헤더가 전체 너비로 깔리고, 그 아래에 사이드 메뉴와 본문이 놓인다.
// 좁은 화면에서는 헤더 오른쪽 햄버거 버튼으로 메뉴를 오른쪽에서 꺼내고, 로그아웃도 메뉴 안에 둔다.
export function AdminShell({
  service,
  services,
  adminId,
  adminName,
  menuItems,
  isLoggingOut,
  onLogout,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const drawerId = useId();
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const closeMenu = () => setIsMenuOpen(false);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  // 화면 도움말 패널 (docs/design/backoffice-guide.md 3절). 열림 상태는 주소에 남기지 않는다.
  const help = useGuideHelpState(service, pathname);
  const isGuideActive = isGuidePath(service, pathname);

  // 메뉴가 열려 있는 동안: Esc로 닫기, 본문 스크롤 잠금, 닫기 버튼으로 포커스 이동.
  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const openButton = openButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      openButton?.focus();
    };
  }, [isMenuOpen]);

  return (
    <div className="min-h-screen">
      <header className={ui.header}>
        {/* 서비스 이름이 로고 자리. 현재 위치(서비스 > 메뉴)는 고른 메뉴와 본문 제목이 대신 알려 준다.
            옆의 서비스 전환 버튼은 권한이 두 개 이상일 때만 보인다(모든 화면 폭). */}
        <div className="flex min-w-0 items-center gap-0.5">
          <Link
            className={`flex cursor-pointer items-center gap-2 rounded-lg text-lg font-extrabold tracking-[-0.02em] text-[var(--brand)] transition hover:text-[var(--brand-hover)] md:text-[19px] ${FOCUS_CLASS_NAME}`}
            href={`/${service}`}
          >
            {/* 서비스 로고(정사각형). 굿플레이스는 아직 없다. */}
            {service === 'choidolsang' ? (
              <Image
                alt=""
                className="size-8 shrink-0 rounded-lg"
                height={128}
                src="/images/choidolsang-logo.png"
                width={128}
              />
            ) : null}
            {ADMIN_SERVICE_LABELS[service]}
          </Link>
          <ServiceSwitchMenu service={service} services={services} />
        </div>

        <div className="flex shrink-0 items-center gap-1 md:gap-3">
          {/* 알림 종은 모든 화면 폭에서 헤더에 둔다(모바일도 서랍에 넣지 않는다). 서비스 설정으로 켜고 끈다. */}
          {ADMIN_NOTIFICATION_SERVICES[service] ? (
            <NotificationBell adminId={adminId} service={service} />
          ) : null}

          {/* 넓은 화면: 화면 모드, 관리자 이름, 로그아웃을 헤더에 둔다. */}
          <div className="hidden items-center gap-3 md:flex">
            <ThemeMenu />
            <AdminNameMenu adminName={adminName} onChangePassword={() => setIsPasswordOpen(true)} />
            <button
              className={SMALL_BUTTON_CLASS_NAME}
              disabled={isLoggingOut}
              onClick={onLogout}
              type="button"
            >
              <Icon className={ui.logoutIcon} name="logout" />
              로그아웃
            </button>
          </div>

          {/* 좁은 화면: 오른쪽 햄버거 버튼으로 메뉴(로그아웃 포함)를 연다. */}
          <button
            aria-controls={drawerId}
            aria-expanded={isMenuOpen}
            aria-label="메뉴 열기"
            className={ui.openButton}
            onClick={() => setIsMenuOpen(true)}
            ref={openButtonRef}
            type="button"
          >
            <Icon className={ui.drawerIcon} name="menu" />
          </button>
        </div>
      </header>

      <div className="md:flex">
        {isMenuOpen ? (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-[var(--backdrop)] md:hidden"
            onClick={() => setIsMenuOpen(false)}
          />
        ) : null}

        <aside
          className={`${ui.aside} ${isMenuOpen ? 'visible translate-x-0' : 'invisible translate-x-full'}`}
          id={drawerId}
        >
          <div className={ui.drawerHead}>
            <span className={ui.drawerBrand}>{ADMIN_SERVICE_LABELS[service]}</span>
            <button
              aria-label="메뉴 닫기"
              className={ui.closeButton}
              onClick={() => setIsMenuOpen(false)}
              ref={closeButtonRef}
              type="button"
            >
              <Icon className={ui.drawerIcon} name="x" />
            </button>
          </div>

          <nav aria-label="메인 메뉴" className={ui.nav}>
            <ul className={ui.menuList}>
              {groupMenuItems(menuItems).map((entry) =>
                entry.kind === 'item' ? (
                  <li key={entry.item.href}>
                    <MenuLink item={entry.item} onNavigate={closeMenu} pathname={pathname} />
                  </li>
                ) : (
                  <MenuGroup
                    group={entry.group}
                    items={entry.items}
                    key={entry.group}
                    onNavigate={closeMenu}
                    pathname={pathname}
                  />
                ),
              )}
            </ul>

            {/* 사용 설명서 입구. 업무 메뉴(ADMIN_MENUS)와 따로 두고, 계정 권한과 상관없이 보인다. */}
            <ul className={ui.guideEntry}>
              <li>
                <Link
                  aria-current={isGuideActive ? 'page' : undefined}
                  className={`${ui.menuLink} ${isGuideActive ? ui.menuLinkActive : ui.menuLinkInactive}`}
                  href={guideHref(service, GUIDE_FIRST_SLUG)}
                  onClick={() => setIsMenuOpen(false)}
                >
                  <Icon
                    className={isGuideActive ? ui.menuIconActive : ui.menuIconInactive}
                    name="book-open"
                  />
                  사용 설명서
                </Link>
              </li>
            </ul>

            {/* AI 에이전트 제공처 표시. 데스크톱은 메뉴 맨 아래. */}
            <PoweredBy className="hidden md:flex" />
          </nav>

          {/* 좁은 화면 전용: 메뉴 맨 아래에 관리자 이름과 로그아웃, 그 아래 이 기기 푸시 알림과 화면 모드. */}
          <div className="m-3 grid gap-2.5 rounded-[18px] bg-[var(--surface)] py-3 pr-3 pl-4 md:hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="max-w-full truncate text-sm font-semibold">{adminName}</span>
                <button
                  className={TEXT_BUTTON_CLASS_NAME}
                  onClick={() => {
                    setIsMenuOpen(false);
                    setIsPasswordOpen(true);
                  }}
                  type="button"
                >
                  내 비밀번호 바꾸기
                </button>
              </div>
              <button
                className={SMALL_BUTTON_CLASS_NAME}
                disabled={isLoggingOut}
                onClick={onLogout}
                type="button"
              >
                <Icon className={ui.logoutIcon} name="logout" />
                로그아웃
              </button>
            </div>
            {/* 이 기기 푸시 알림 스위치(ADR-0027 6-3). 서랍이 열릴 때 상태를 확인한다. */}
            <div>
              <PushDeviceToggle active={isMenuOpen} variant="drawer" />
            </div>
            <ThemeSegment />
          </div>

          {/* 좁은 화면: 화면 모드 아래에 제공처 표시. */}
          <PoweredBy className="mb-4 flex md:hidden" />
        </aside>

        <main className="min-w-0 flex-1">
          <GuideHelpContext value={help}>{children}</GuideHelpContext>
        </main>

        <GuideHelpPanel help={help} />
      </div>

      <MyPasswordDialog isOpen={isPasswordOpen} onClose={() => setIsPasswordOpen(false)} />
    </div>
  );
}
