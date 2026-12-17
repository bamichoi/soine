'use client';

import { useEffect, useRef, useState } from 'react';
import { layoutWideCells } from '@/lib/archive';
import type { ArchiveItem } from './archive-view';
import { Lightbox } from './lightbox';
import { SlotPicture } from './slot-picture';

/** 처음에 그릴 장수: 모바일 12, 데스크톱 18. 끝에 닿으면 같은 수만큼 더 그린다 (명세 3-3). */
const PAGE_MOBILE = 12;
const PAGE_DESKTOP = 18;
const DESKTOP_QUERY = '(min-width: 48rem)';

function pageSize(): number {
  return window.matchMedia(DESKTOP_QUERY).matches ? PAGE_DESKTOP : PAGE_MOBILE;
}

function cellClass(wideMobile: boolean, wideDesktop: boolean): string {
  const mobile = wideMobile ? 'col-span-2' : '';
  const desktop = wideDesktop ? 'md:col-span-2' : 'md:col-span-1';
  return `${mobile} ${desktop}`;
}

function frameClass(wideMobile: boolean, wideDesktop: boolean): string {
  const mobile = wideMobile ? 'aspect-[3/2]' : 'aspect-[4/5]';
  const desktop = wideDesktop ? 'md:aspect-[3/2]' : 'md:aspect-[4/5]';
  return `${mobile} ${desktop}`;
}

function cellSizes(wideMobile: boolean, wideDesktop: boolean): string {
  return `(min-width: 768px) ${wideDesktop ? '66vw' : '33vw'}, ${wideMobile ? '100vw' : '50vw'}`;
}

export function ArchiveGrid({ items }: { items: ArchiveItem[] }) {
  const [count, setCount] = useState(PAGE_MOBILE);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // 데스크톱이면 첫 묶음을 18장으로
  useEffect(() => {
    setCount((current) => Math.max(current, pageSize()));
  }, []);

  // 끝 표시가 화면 가까이 오면 다음 묶음을 그린다
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || count >= items.length) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setCount((current) => Math.min(items.length, current + pageSize()));
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [count, items.length]);

  const shown = items.slice(0, count);
  const wideMobile = layoutWideCells(shown, 2);
  const wideDesktop = layoutWideCells(shown, 3);

  return (
    <>
      <ul className="grid grid-cols-2 gap-1 pb-15 md:grid-cols-3 md:px-(--gutter) md:pb-20">
        {shown.map((item, index) => (
          <li key={item.id} className={cellClass(wideMobile[index], wideDesktop[index])}>
            <button
              type="button"
              onClick={() => setOpenIndex(index)}
              className="group block w-full cursor-pointer text-left"
            >
              <span
                className={`relative block w-full group-hover:brightness-[.94] ${frameClass(wideMobile[index], wideDesktop[index])}`}
              >
                <SlotPicture
                  image={item}
                  sizes={cellSizes(wideMobile[index], wideDesktop[index])}
                />
              </span>
              {item.caption ? (
                <span className="block px-(--gutter) pt-1.5 text-[12px] text-muted md:px-0">
                  {item.caption}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      {count < items.length ? <div ref={sentinelRef} aria-hidden="true" className="h-px" /> : null}
      {openIndex === null ? null : (
        <Lightbox
          items={items}
          index={openIndex}
          onIndexChange={setOpenIndex}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </>
  );
}
