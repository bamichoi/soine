'use client';

import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { type ArchiveConcept, filterPhotos } from '@/lib/archive';
import type { SlotGroupItem } from '@/lib/image-slots';
import { ArchiveGrid } from './archive-grid';

export type ArchiveItem = SlotGroupItem & {
  /** 사진 아래 설명 (`컨셉 이름 · 연월`). 없으면 생략 */
  caption: string | null;
};

type ArchiveViewProps = {
  items: ArchiveItem[];
  chips: ArchiveConcept[];
  /** 주소 `?concept=` 값. null이면 전체 */
  activeConceptId: string | null;
};

// 칩: 글자만, 고른 칩은 1px 검정 테두리 (2026-12-17 변경)
const CHIP = 'flex-none cursor-pointer border px-2.5 py-1.5 text-[13px] whitespace-nowrap';

/** 컨셉 칩 거르기 + 사진 격자 (명세 3-3). 거르기는 주소에 남겨 공유·뒤로 가기를 지킨다. */
export function ArchiveView({ items, chips, activeConceptId }: ArchiveViewProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [active, setActive] = useOptimistic(activeConceptId);

  function select(conceptId: string | null) {
    if (conceptId === active) {
      return;
    }
    const href = conceptId ? `/archive?concept=${encodeURIComponent(conceptId)}` : '/archive';
    startTransition(() => {
      setActive(conceptId);
      router.push(href, { scroll: false });
    });
  }

  const filtered = filterPhotos(items, active);
  const options: { id: string | null; name: string }[] = [{ id: null, name: '전체' }, ...chips];

  return (
    <>
      {chips.length > 0 ? (
        // 칩 줄만 가로로 밀어 보기. fieldset 기본 min-width(min-content)를 0으로 풀어 페이지 가로 스크롤을 막는다.
        <fieldset className="min-w-0">
          <legend className="sr-only">컨셉으로 거르기</legend>
          <div className="flex gap-1 overflow-x-auto px-(--gutter) pb-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {options.map((option) => {
              const pressed = option.id === active;
              return (
                <button
                  key={option.id ?? 'all'}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => select(option.id)}
                  className={`${CHIP} ${pressed ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink'}`}
                >
                  {option.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      {filtered.length === 0 ? (
        <p className="px-(--gutter) pt-10 pb-30 text-muted">이 컨셉 사진을 준비하고 있어요.</p>
      ) : (
        // 거르기가 바뀌면 나눠 받기·크게 보기 상태를 처음부터 다시 시작한다
        <ArchiveGrid key={active ?? 'all'} items={filtered} />
      )}
    </>
  );
}
