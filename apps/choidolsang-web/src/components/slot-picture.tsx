'use client';

import { getImageProps } from 'next/image';
import { useCallback, useState } from 'react';
import type { SlotImage } from '@/lib/image-slots';
import { Icon } from './icon';

type SlotPictureProps = {
  /** getSlot/getSlotGroup이 돌려준 사진. null이면 빈 슬롯 모습 */
  image: SlotImage | null;
  /** next/image sizes. 칸 폭에 맞춰 넘긴다 */
  sizes: string;
  /** 칸을 채우는 방식 (기본 cover) */
  fit?: 'cover' | 'contain';
  /** 첫 화면 사진이면 먼저 받는다 */
  eager?: boolean;
  /** 빈 슬롯 모습. 목록 격자에서는 표식 없는 회색 칸(blank) */
  tone?: SlotTone;
};

type SlotTone = 'light' | 'blank';

const EMPTY_TONE_CLASS: Record<SlotTone, string> = {
  light: 'border border-line bg-paper text-ink',
  blank: 'bg-placeholder',
};

/** 모바일 전용 사진(srcMobile)을 쓰는 폭 */
const MOBILE_MEDIA = '(max-width: 47.99rem)';

/**
 * 이미지 슬롯 하나를 그린다. 부모가 칸 비율(relative + aspect/높이)을 잡고, 이 부품은 칸을 꽉 채운다.
 * - focalX/Y를 object-position으로 써서 자른다 (명세 5-2).
 * - srcMobile이 있으면 모바일 폭에서 그 사진을 쓴다(art direction, next/image getImageProps).
 * - 비었거나 받기에 실패하면 아이보리 + 물결 표식 (명세 7절). 깨진 이미지 아이콘을 보이지 않는다.
 */
export function SlotPicture({
  image,
  sizes,
  fit = 'cover',
  eager = false,
  tone = 'light',
}: SlotPictureProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  const src = image?.src ?? null;

  // 하이드레이션 전에 이미 받아진 사진은 onLoad가 오지 않으므로 붙을 때 한 번 확인한다.
  const imgRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (node?.complete && src) {
        if (node.naturalWidth > 0) {
          setLoadedSrc(src);
        } else {
          setFailedSrc(src);
        }
      }
    },
    [src],
  );

  if (!image || failedSrc === image.src) {
    return <EmptySlot tone={tone} />;
  }

  const common = {
    alt: image.alt,
    fill: true,
    sizes,
    loading: eager ? ('eager' as const) : ('lazy' as const),
    fetchPriority: eager ? ('high' as const) : undefined,
    // 백엔드가 이미 크기별로 줄여 둔 사진은 Next 이미지 최적화를 거치지 않는다
    unoptimized: /^https?:\/\//.test(image.src),
  };
  const { props: desktop } = getImageProps({ ...common, src: image.src });
  const mobile = image.srcMobile ? getImageProps({ ...common, src: image.srcMobile }).props : null;
  const loaded = loadedSrc === image.src;

  return (
    <picture className="absolute inset-0 block bg-placeholder">
      {mobile ? <source media={MOBILE_MEDIA} srcSet={mobile.srcSet ?? mobile.src} /> : null}
      {/* art direction은 getImageProps + picture가 next 권장 방식이다 */}
      <img
        {...desktop}
        ref={imgRef}
        alt={image.alt}
        onLoad={() => setLoadedSrc(image.src)}
        onError={() => setFailedSrc(image.src)}
        className={`transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        style={{
          ...desktop.style,
          objectFit: fit,
          objectPosition: `${image.focalX}% ${image.focalY}%`,
        }}
      />
    </picture>
  );
}

/** 빈 슬롯 모습: 바탕 + 가운데 물결 표식 (blank는 회색 칸만) */
export function EmptySlot({ tone = 'light' }: { tone?: SlotTone }) {
  return (
    <div className={`absolute inset-0 flex items-center justify-center ${EMPTY_TONE_CLASS[tone]}`}>
      {tone === 'blank' ? null : <Icon name="empty-mark" className="size-[72px] opacity-35" />}
    </div>
  );
}
