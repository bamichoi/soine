import Link from 'next/link';
import { OUTLINE_BUTTON } from '@/components/button-styles';
import { CtaBand } from '@/components/cta-band';
import { HEADER_PHOTO_ATTR } from '@/components/navigation';
import { EmptySlot, SlotPicture } from '@/components/slot-picture';
import { HOME_INTRO, WORDMARK } from '@/content/site';
import { getSlotGroup } from '@/lib/slots';

export default async function HomePage() {
  const photos = await getSlotGroup('home-feature');
  const hasPhotos = photos.length > 0;
  const headerPhotoProps = hasPhotos ? { [HEADER_PHOTO_ATTR]: '' } : {};

  return (
    <>
      {/* 사진 이어 보기 + 아래에 붙는 큰 워드마크 (명세 3-1) */}
      <section aria-label="대표 사진" className="relative" {...headerPhotoProps}>
        {hasPhotos ? (
          photos.map((photo, index) => (
            <div key={photo.id} className="relative h-svh w-full">
              <SlotPicture image={photo} sizes="100vw" eager={index === 0} />
            </div>
          ))
        ) : (
          // 0장이면 아이보리 화면 가득 + 가운데 물결 표식, 워드마크는 --ink
          <div className="relative h-svh w-full">
            <EmptySlot />
          </div>
        )}
        <div className="pointer-events-none sticky bottom-0 z-[5] -mt-[100svh] flex h-svh items-end justify-center px-(--gutter) pb-[clamp(12px,3vw,32px)]">
          {hasPhotos ? (
            // 밝은 사진에서도 흰 글자가 읽히도록 아래 45% 그늘
            <span
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[45%] bg-linear-to-t from-(--scrim) to-transparent"
            />
          ) : null}
          <h1
            className={`relative whitespace-nowrap font-serif text-[clamp(64px,17.5vw,300px)] leading-[0.8] tracking-[-0.02em] ${hasPhotos ? 'text-on-photo' : 'text-ink'}`}
          >
            {WORDMARK}
          </h1>
        </div>
      </section>

      <section aria-label="소개" className="px-(--gutter) py-24 text-center">
        <p className="mx-auto mb-7 max-w-[28em]">
          {HOME_INTRO[0]}
          <br />
          {HOME_INTRO[1]}
        </p>
        <Link href="/concepts" className={OUTLINE_BUTTON}>
          돌상 컨셉 보기
        </Link>
      </section>

      <CtaBand />
    </>
  );
}
