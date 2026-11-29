'use client';

import { Icon } from '@/components/icon';
import { THEME_OPTIONS, type ThemeChoice, useTheme } from '@/lib/theme';
import { FOCUS_CLASS_NAME } from '@/lib/ui';
import {
  POPUP_MENU_BUTTON_CLASS_NAME,
  POPUP_MENU_ITEM_CLASS_NAME,
  POPUP_MENU_PANEL_CLASS_NAME,
  usePopupMenu,
} from '@/lib/use-popup-menu';

// 화면 모드 버튼과 메뉴 (docs/design/backoffice-theme.md 3절, 시안 docs/design/backoffice-dark.html (d)).
// 데스크톱 헤더·로그인 화면은 아이콘 버튼 + 메뉴, 모바일 서랍은 3칸 세그먼트(ThemeSegment).

const THEME_LABELS: Record<ThemeChoice, string> = {
  dark: '다크',
  light: '라이트',
  system: '시스템',
};

const THEME_ICONS = {
  dark: 'moon',
  light: 'sun',
  system: 'monitor',
} as const;

type ThemeMenuProps = {
  /** 헤더는 32px(sm), 로그인 화면은 36px(md) */
  size?: 'sm' | 'md';
};

export function ThemeMenu({ size = 'sm' }: ThemeMenuProps) {
  const [theme, setTheme] = useTheme();
  const menu = usePopupMenu(THEME_OPTIONS.length);
  // 열 때 고른 항목에 포커스를 둔다(버튼 Enter·Space·↓).
  const checkedIndex = THEME_OPTIONS.findIndex((option) => option.value === theme);

  function choose(choice: ThemeChoice) {
    setTheme(choice);
    menu.close(true);
  }

  return (
    <div className="relative" ref={menu.containerRef}>
      <button
        aria-controls={menu.isOpen ? menu.menuId : undefined}
        aria-expanded={menu.isOpen}
        aria-haspopup="menu"
        aria-label="화면 모드"
        className={`${POPUP_MENU_BUTTON_CLASS_NAME} ${size === 'md' ? 'size-9' : 'size-8'}`}
        onClick={() => (menu.isOpen ? menu.close(false) : menu.open(checkedIndex))}
        onKeyDown={(event) => menu.handleButtonKeyDown(event, checkedIndex)}
        ref={menu.buttonRef}
        title={`화면 모드: ${THEME_LABELS[theme]}`}
        type="button"
      >
        <Icon className="size-[18px]" name={THEME_ICONS[theme]} />
      </button>

      {menu.isOpen ? (
        <div
          aria-label="화면 모드"
          className={`${POPUP_MENU_PANEL_CLASS_NAME} right-0 w-37`}
          id={menu.menuId}
          onKeyDown={menu.handleMenuKeyDown}
          role="menu"
        >
          {THEME_OPTIONS.map((option, index) => {
            const isChecked = option.value === theme;

            return (
              <button
                aria-checked={isChecked}
                className={`${POPUP_MENU_ITEM_CLASS_NAME} ${isChecked ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'}`}
                key={option.value}
                onClick={() => choose(option.value)}
                ref={menu.setItemRef(index)}
                role="menuitemradio"
                tabIndex={-1}
                type="button"
              >
                <Icon className="size-4 shrink-0" name={option.icon} />
                {option.label}
                {isChecked ? (
                  <Icon className="ml-auto size-4 shrink-0 text-[var(--brand)]" name="check" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** 모바일 서랍 아래 카드의 3칸 세그먼트. 누르면 바로 적용하고 서랍은 열어 둔다. */
export function ThemeSegment() {
  const [theme, setTheme] = useTheme();

  return (
    <fieldset
      aria-label="화면 모드"
      className="m-0 grid grid-cols-3 rounded-[14px] border-0 bg-[var(--background)] p-1"
    >
      {THEME_OPTIONS.map((option) => {
        const isPressed = option.value === theme;

        return (
          <button
            aria-pressed={isPressed}
            className={`flex h-8 cursor-pointer items-center justify-center gap-1 rounded-[10px] text-[13px] font-bold transition ${
              isPressed
                ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-(--shadow-xs)'
                : 'text-[var(--muted)] hover:text-[var(--foreground)]'
            } ${FOCUS_CLASS_NAME}`}
            key={option.value}
            onClick={() => setTheme(option.value)}
            type="button"
          >
            <Icon className="size-3.5 shrink-0" name={option.icon} />
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}
