'use client';

import { useRef } from 'react';
import { stepIndex } from '@/lib/archive';
import type { SlotImage } from '@/lib/image-slots';
import { useModalFocus } from '@/lib/use-modal-focus';
import { SlotPicture } from './slot-picture';

type LightboxProps = {
  /** 지금 거른 사진들. 이 안에서만 넘긴다 */
  items: (SlotImage & { id: string })[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
};

const SWIPE_THRESHOLD = 40;

/**
 * 사진 크게 보기 (명세 3-3). ←/→/Esc, 모바일 좌우 밀기.
 * 닫히면 누른 사진으로 포커스가 돌아간다(useModalFocus가 연 요소를 기억한다).
 */
export function Lightbox({ items, index, onIndexChange, onClose }: LightboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchStartX = useRef<number | null>(null);
  const total = items.length;
  const current = items[index];

  const go = (delta: number) => onIndexChange(stepIndex(index, delta, total));

  useModalFocus({
    open: true,
    containerRef,
    initialFocusRef: closeRef,
    onClose,
    onKeyDown: (event) => {
      if (event.key === 'ArrowLeft') {
        go(-1);
      } else if (event.key === 'ArrowRight') {
        go(1);
      }
    },
  });

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="사진 크게 보기"
      className="fixed inset-0 z-50 grid grid-rows-[var(--header-h)_1fr_auto] bg-[rgba(20,18,15,0.96)] text-on-photo"
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        const end = event.changedTouches[0]?.clientX;
        if (start === null || end === undefined) {
          return;
        }
        const distance = end - start;
        if (Math.abs(distance) > SWIPE_THRESHOLD) {
          go(distance < 0 ? 1 : -1);
        }
      }}
    >
      <div className="caps-label flex items-center justify-between px-(--gutter)">
        <span aria-live="polite">
          {index + 1} / {total}
        </span>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="caps-label inline-flex min-h-11 items-center"
        >
          Close
        </button>
      </div>
      <div className="relative min-h-0 px-(--gutter)">
        <div className="relative h-full w-full">
          <SlotPicture
            key={current?.id}
            image={current ?? null}
            sizes="100vw"
            fit="contain"
            tone="dark"
            eager
          />
        </div>
      </div>
      <div className="caps-label flex justify-between px-(--gutter) pt-4 pb-6">
        <button
          type="button"
          aria-label="이전 사진"
          onClick={() => go(-1)}
          className="caps-label inline-flex min-h-11 items-center px-1"
        >
          ← Prev
        </button>
        <button
          type="button"
          aria-label="다음 사진"
          onClick={() => go(1)}
          className="caps-label inline-flex min-h-11 items-center px-1"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
