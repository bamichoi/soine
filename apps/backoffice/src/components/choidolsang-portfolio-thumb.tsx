import { Icon } from '@/components/icon';
import { focalCss, ratioCss } from '@/lib/choidolsang-portfolio';
import type { PortfolioRatio, PortfolioThumb } from '@/lib/choidolsang-portfolio-types';

// 목록·사진 줄 미리보기 칸 (명세 3-2·5-4). 128×72 칸(모바일 100×56) 안 왼쪽 정렬,
// 사진은 칸 높이 × 자리 비율로 초점대로 자른다. 비어 있으면 회색 칸 + '비어 있음'.

export function PortfolioThumbBox({
  cover,
  ratio,
}: {
  cover: PortfolioThumb | null;
  ratio: PortfolioRatio;
}) {
  if (!cover?.url) {
    return (
      <span className="grid h-14 w-[100px] place-items-center rounded-lg bg-[var(--background)] md:h-[72px] md:w-32">
        <span className="flex flex-col items-center gap-0.5">
          <Icon className="size-4 text-[var(--muted)]/50 md:size-5" name="photo" />
          <span className="text-[11px] font-semibold text-[var(--muted)]">비어 있음</span>
        </span>
      </span>
    );
  }

  return (
    <span className="flex h-14 w-[100px] items-center md:h-[72px] md:w-32">
      {/* biome-ignore lint/performance/noImgElement: 백엔드가 이미 줄인 변환본을 그대로 보인다(Next 이미지 최적화를 거치지 않는다). */}
      <img
        alt=""
        className="h-full max-w-full rounded-lg bg-[var(--background)] object-cover"
        decoding="async"
        loading="lazy"
        src={cover.url}
        style={{
          aspectRatio: ratioCss(ratio),
          objectPosition: focalCss(cover.focalX, cover.focalY),
        }}
      />
    </span>
  );
}
