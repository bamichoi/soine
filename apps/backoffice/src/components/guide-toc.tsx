'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { Icon } from '@/components/icon';
import { FOCUS_CLASS_NAME } from '@/lib/ui';

// 설명서 목차 (docs/design/backoffice-guide.md 6절).
// 768 이상: 왼쪽 216px 열(현재 글 알약 + 그 글의 소제목 목록, 스크롤에 따라 지금 읽는 소제목 표시)
// 768 미만: 글 위 접히는 칸. 펼치면 글을 아래로 밀고(덮지 않음), 항목을 누르면 접힌다. 소제목 목록은 없다.

export type GuideTocItem = { slug: string; title: string; href: string };

export type GuideTocGroupView = { title: string | null; items: GuideTocItem[] };

export type GuideTocHeading = { anchor: string; title: string };

type GuideTocProps = {
  groups: GuideTocGroupView[];
  /** 지금 글. 없는 글 주소면 null */
  currentSlug: string | null;
  currentTitle: string | null;
  /** 지금 글의 소제목 */
  headings: GuideTocHeading[];
};

/** 머리글 높이(64px) + 여유. 이보다 위로 올라간 소제목 중 마지막이 '지금 읽는 소제목'이다. */
const ACTIVE_OFFSET = 96;

function useActiveHeading(headings: GuideTocHeading[]): string | null {
  const [active, setActive] = useState<string | null>(headings[0]?.anchor ?? null);

  useEffect(() => {
    const elements = headings
      .map((heading) => document.getElementById(heading.anchor))
      .filter((element): element is HTMLElement => element !== null);

    if (elements.length === 0) {
      return;
    }

    function update() {
      let current = elements[0].id;

      for (const element of elements) {
        if (element.getBoundingClientRect().top <= ACTIVE_OFFSET) {
          current = element.id;
        }
      }

      setActive(current);
    }

    const observer = new IntersectionObserver(update, {
      rootMargin: `-${ACTIVE_OFFSET}px 0px 0px 0px`,
      threshold: [0, 1],
    });

    for (const element of elements) {
      observer.observe(element);
    }

    update();

    return () => observer.disconnect();
  }, [headings]);

  return active;
}

/** 주소에 #소제목이 있으면 그 소제목으로 옮긴다. 글은 로그인 확인 뒤에 그려지므로 브라우저 기본 이동이 닿지 않는다. */
function useScrollToHash(currentSlug: string | null) {
  useEffect(() => {
    if (!currentSlug || !window.location.hash) {
      return;
    }

    const id = decodeURIComponent(window.location.hash.slice(1));
    document.getElementById(id)?.scrollIntoView();
  }, [currentSlug]);
}

const TOC_LINK_CLASS_NAME = `flex cursor-pointer items-center rounded-[10px] px-3 text-sm transition ${FOCUS_CLASS_NAME}`;

function DesktopToc({ groups, currentSlug, headings }: GuideTocProps) {
  const activeHeading = useActiveHeading(headings);

  return (
    <nav
      aria-label="설명서 목차"
      className="sticky top-16 hidden max-h-[calc(100vh-4rem)] w-[216px] shrink-0 overflow-y-auto pt-4 pb-6 md:block"
    >
      {groups.map((group, groupIndex) => (
        <div key={group.title ?? `group-${groupIndex}`}>
          {group.title ? (
            <h3 className="mt-5 mb-1.5 px-3 text-[13px] font-semibold text-[var(--muted)]">
              {group.title}
            </h3>
          ) : null}
          <ul className={`flex flex-col gap-0.5 ${group.title || groupIndex === 0 ? '' : 'mt-5'}`}>
            {group.items.map((item) => {
              const isCurrent = item.slug === currentSlug;

              return (
                <li key={item.slug}>
                  <Link
                    aria-current={isCurrent ? 'page' : undefined}
                    className={`${TOC_LINK_CLASS_NAME} h-9 ${
                      isCurrent
                        ? 'bg-[var(--surface)] font-bold text-[var(--foreground)] shadow-(--shadow-xs)'
                        : 'font-semibold text-[var(--muted)] hover:bg-[var(--surface)]/60 hover:text-[var(--foreground)]'
                    }`}
                    href={item.href}
                  >
                    {item.title}
                  </Link>
                  {isCurrent && headings.length > 0 ? (
                    <ul className="my-1.5 ml-[18px] border-l border-[var(--line)]">
                      {headings.map((heading) => {
                        const isActive = heading.anchor === activeHeading;

                        return (
                          <li key={heading.anchor}>
                            <a
                              aria-current={isActive ? 'location' : undefined}
                              className={`relative block cursor-pointer rounded-r-md py-1 pl-3 text-[13px] transition hover:text-[var(--foreground)] ${FOCUS_CLASS_NAME} ${
                                isActive
                                  ? 'font-bold text-[var(--foreground)] before:absolute before:inset-y-1 before:-left-px before:w-0.5 before:rounded-sm before:bg-[var(--brand)]'
                                  : 'font-medium text-[var(--muted)]'
                              }`}
                              href={`#${heading.anchor}`}
                            >
                              {heading.title}
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function MobileToc({ groups, currentSlug, currentTitle }: GuideTocProps) {
  const listId = useId();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="md:hidden">
      <button
        aria-controls={listId}
        aria-expanded={isOpen}
        className={`mb-3 flex h-12 w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] bg-[var(--surface)] pr-3 pl-4 ${FOCUS_CLASS_NAME}`}
        onClick={() => setIsOpen((value) => !value)}
        type="button"
      >
        <span className="min-w-0 truncate text-left">
          <span className="text-[13px] font-semibold text-[var(--muted)]">목차</span>
          {currentTitle ? (
            <b className="ml-2 text-[15px] font-bold text-[var(--foreground)]">{currentTitle}</b>
          ) : null}
        </span>
        <Icon
          className={`size-5 shrink-0 text-[var(--muted)] transition motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
          name="chevron-down"
        />
      </button>
      {isOpen ? (
        <nav
          aria-label="설명서 목차"
          className="-mt-1 mb-3 rounded-[18px] bg-[var(--surface)] p-2"
          id={listId}
        >
          {groups.map((group, groupIndex) => (
            <div key={group.title ?? `group-${groupIndex}`}>
              {group.title ? (
                <h3 className="mt-2.5 mb-1 px-2.5 text-xs font-semibold text-[var(--muted)]">
                  {group.title}
                </h3>
              ) : null}
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const isCurrent = item.slug === currentSlug;

                  return (
                    <li key={item.slug}>
                      <Link
                        aria-current={isCurrent ? 'page' : undefined}
                        className={`${TOC_LINK_CLASS_NAME} h-10 ${
                          isCurrent
                            ? 'bg-[var(--background)] font-bold text-[var(--foreground)]'
                            : 'font-semibold text-[var(--muted)] hover:bg-[var(--background)]/60 hover:text-[var(--foreground)]'
                        }`}
                        href={item.href}
                        onClick={() => setIsOpen(false)}
                      >
                        {item.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

/** 설명서 목차. 데스크톱 열과 모바일 접히는 칸을 함께 그리고 폭에 따라 하나만 보인다. */
export function GuideToc(props: GuideTocProps) {
  useScrollToHash(props.currentSlug);

  return (
    <>
      <MobileToc {...props} />
      <DesktopToc {...props} />
    </>
  );
}
