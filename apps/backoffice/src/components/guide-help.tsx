'use client';

import Link from 'next/link';
import { type KeyboardEvent, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { GuideProse } from '@/components/guide-prose';
import { Icon } from '@/components/icon';
import { type GuideMatch, guideHref } from '@/content/guide/registry';
import { GuideHelpContext, type GuideHelpValue } from '@/lib/guide-help-state';
import { FOCUS_CLASS_NAME, ICON_BUTTON_CLASS_NAME } from '@/lib/ui';

// 화면 도움말 (docs/design/backoffice-guide.md 2·3절, ADR-0018).
// 제목 옆 버튼(GuideHelpButton)을 누르면 AdminShell의 패널(GuideHelpPanel)에 지금 메뉴의 설명 글이 열린다.
// - 1280 이상: 본문 옆에 붙는 열 / 768–1279: 본문 위에 뜨는 패널(둘 다 비모달) / 768 미만: 오른쪽 전체 높이 패널(모달 dialog, 뒤 어둡게)
// - 열림 상태는 셸의 상태로만 두고 주소에 남기지 않는다. 새로 고침하면 닫힌 채로 시작한다.
// - 다른 메뉴로 옮기면 그 메뉴 글로 바뀌고, 설명이 없는 화면(설명서 페이지, 빈 화면 등)으로 가면 닫힌다.
//   서비스를 바꾸면 셸이 새로 그려져 닫힌다.

const DESKTOP_QUERY = '(min-width: 768px)';

/** 패널 안 소제목 id 앞말. 설명서 페이지의 소제목 id와 겹치지 않게 한다. */
const PANEL_ID_PREFIX = 'guide-help-';

const HELP_BUTTON_BASE_CLASS_NAME = `grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] transition md:size-8 ${FOCUS_CLASS_NAME}`;

/** 제목 옆 도움말 버튼. 셸 밖이거나 지금 화면에 설명이 없으면 그리지 않는다. */
export function GuideHelpButton() {
  const help = useContext(GuideHelpContext);

  if (!help?.match) {
    return null;
  }

  return (
    <button
      aria-controls={help.isOpen ? help.panelId : undefined}
      aria-expanded={help.isOpen}
      aria-label={`${help.match.menu.label} 화면 도움말`}
      className={`${HELP_BUTTON_BASE_CLASS_NAME} ${
        help.isOpen
          ? 'bg-[var(--surface)] text-[var(--brand)] shadow-(--shadow-xs)'
          : 'text-[var(--muted)]/70 hover:bg-[var(--surface)] hover:text-[var(--foreground)] active:bg-[var(--line)]/70'
      }`}
      data-guide-help-button=""
      onClick={(event) => help.toggle(event.currentTarget)}
      type="button"
    >
      <Icon className="size-5" name="help-circle" />
    </button>
  );
}

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
}

type PanelContentProps = {
  help: GuideHelpValue;
  match: GuideMatch;
  /** 시트(모바일)면 true */
  isSheet: boolean;
};

/** 머리(제목·닫기) · 본문 · 아래 링크. 붙는 열·뜨는 패널·시트가 같이 쓴다. */
function PanelContent({ help, match, isSheet }: PanelContentProps) {
  const titleId = `${help.panelId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const shownSlugRef = useRef<string | null>(null);
  const { article, section } = match;

  // 처음 열 때: 제목으로 포커스, 지금 화면의 절로 옮겨 둔다.
  // 열린 채 다른 메뉴로 가면 맨 위로, 같은 메뉴 안(목록 → 상세 → 수정)이면 스크롤을 그대로 둔다.
  useEffect(() => {
    const body = bodyRef.current;

    if (!body) {
      return;
    }

    if (shownSlugRef.current === null) {
      titleRef.current?.focus({ preventScroll: true });
      // 시트는 부모 효과에서 showModal로 보이게 되므로, 그 뒤(다음 그림 전)에 위치를 잰다.
      const frame = window.requestAnimationFrame(() => {
        const target = document.getElementById(`${PANEL_ID_PREFIX}${section.anchor}`);
        body.scrollTop = target ? Math.max(0, target.offsetTop - 4) : 0;
        shownSlugRef.current = article.slug;
      });
      return () => window.cancelAnimationFrame(frame);
    }

    if (shownSlugRef.current !== article.slug) {
      body.scrollTop = 0;
    }

    shownSlugRef.current = article.slug;
  }, [article.slug, section.anchor]);

  // 시트 안 링크는 시트를 닫고 옮긴다. 데스크톱 패널은 열어 둔다(설명서 페이지로 가면 저절로 닫힌다).
  const onNavigate = isSheet ? () => help.close({ restoreFocus: false }) : undefined;

  return (
    <>
      <div
        className={`flex shrink-0 items-center justify-between gap-2 ${
          isSheet ? 'h-14 pr-2 pl-5' : 'h-[60px] pr-3 pl-[22px]'
        }`}
      >
        <h2
          className="rounded-md text-[17px] font-extrabold tracking-[-0.01em] outline-none"
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
        >
          {match.menu.label} 도움말
        </h2>
        <button
          aria-label="도움말 닫기"
          className={`${ICON_BUTTON_CLASS_NAME} ${isSheet ? 'size-10' : ''}`}
          onClick={() => help.close()}
          type="button"
        >
          <Icon className={isSheet ? 'size-[22px]' : 'size-5'} name="x" />
        </button>
      </div>
      <div
        className={`relative min-h-0 flex-1 overflow-y-auto pb-5 ${isSheet ? 'px-5' : 'px-[22px]'}`}
        ref={bodyRef}
      >
        <GuideProse
          article={article}
          idPrefix={PANEL_ID_PREFIX}
          onNavigate={onNavigate}
          service={help.service}
          size="panel"
        />
      </div>
      <div
        className={`shrink-0 border-t border-[var(--line)]/60 ${
          isSheet ? 'px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]' : 'px-[22px] py-3.5'
        }`}
      >
        <Link
          className={`group inline-flex cursor-pointer items-center gap-0.5 rounded-md text-sm font-bold text-[var(--brand)] underline-offset-4 hover:text-[var(--brand-hover)] hover:underline ${FOCUS_CLASS_NAME}`}
          href={guideHref(help.service, article.slug, section.anchor)}
          onClick={onNavigate}
        >
          전체 설명서 보기
          <Icon className="size-4 transition group-hover:translate-x-0.5" name="chevron-right" />
        </Link>
      </div>
    </>
  );
}

/** 데스크톱: 비모달 패널. 포커스를 가두지 않고, 패널 안에 포커스가 있을 때만 Esc로 닫는다. */
function DockedPanel({ help, match }: { help: GuideHelpValue; match: GuideMatch }) {
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      help.close();
    }
  }

  return (
    <div className="fixed top-[72px] right-4 bottom-4 z-10 flex w-[min(380px,calc(100vw-2rem))] animate-[guide-panel-in_200ms_ease-out] motion-reduce:animate-none xl:sticky xl:top-16 xl:right-auto xl:bottom-auto xl:z-auto xl:h-[calc(100vh-4rem)] xl:w-[380px] xl:shrink-0 xl:animate-none xl:pt-2 xl:pr-8 xl:pb-6">
      <aside
        aria-labelledby={`${help.panelId}-title`}
        className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[20px] bg-[var(--surface)] shadow-(--shadow-pop) xl:shadow-none"
        id={help.panelId}
        onKeyDown={handleKeyDown}
      >
        <PanelContent help={help} isSheet={false} match={match} />
      </aside>
    </div>
  );
}

/**
 * 모바일: 오른쪽에서 미끄러져 들어오는 화면 높이 전체 패널(네이티브 dialog 모달).
 * 뒤는 어둡게 깔리고(::backdrop), 포커스 가두기·Esc는 dialog가 한다. 움직임은 globals.css의 .guide-drawer.
 */
function SheetPanel({ help, match }: { help: GuideHelpValue; match: GuideMatch }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  // 열려 있는 동안 본문 스크롤을 잠근다(메뉴 서랍과 같은 방법).
  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
      // showModal은 첫 버튼(닫기)에 포커스를 주므로, 명세대로 시트 제목으로 옮긴다.
      dialog.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus({ preventScroll: true });
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    // 뒤 막(dialog 바깥)을 누르면 닫는다. 키보드는 dialog의 Esc로 닫는다.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc 닫기는 네이티브 dialog가 맡는다.
    <dialog
      aria-labelledby={`${help.panelId}-title`}
      className="guide-drawer fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(400px,calc(100vw-48px))] max-w-none flex-col overflow-hidden rounded-l-[20px] border-0 bg-[var(--surface)] p-0 text-[var(--foreground)] shadow-(--shadow-pop) outline-none open:flex"
      id={help.panelId}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          help.close();
        }
      }}
      onClose={() => help.close()}
      ref={dialogRef}
    >
      <PanelContent help={help} isSheet match={match} />
    </dialog>
  );
}

/** AdminShell의 본문 옆 자리. 열려 있고 지금 화면에 설명이 있을 때만 그린다. */
export function GuideHelpPanel({ help }: { help: GuideHelpValue }) {
  const isDesktop = useIsDesktop();

  if (!help.isOpen || !help.match) {
    return null;
  }

  return isDesktop ? (
    <DockedPanel help={help} match={help.match} />
  ) : (
    <SheetPanel help={help} match={help.match} />
  );
}
