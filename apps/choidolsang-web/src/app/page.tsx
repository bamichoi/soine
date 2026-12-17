import { HEADER_PHOTO_ATTR } from '@/components/navigation';
import { EmptySlot, SlotPicture } from '@/components/slot-picture';
import { WORDMARK } from '@/content/site';
import { getSlotGroup } from '@/lib/slots';

/** 홈 사진은 화면 꽉 찬 3장 (명세 10-2) */
const HOME_PHOTO_COUNT = 3;

export default async function HomePage() {
  const photos = (await getSlotGroup('home-feature')).slice(0, HOME_PHOTO_COUNT);
  const hasPhotos = photos.length > 0;
  const headerPhotoProps = hasPhotos ? { [HEADER_PHOTO_ATTR]: '' } : {};

  return (
    // 사진 이어 보기 + 화면 아래에 고정된 큰 워드마크. 사진 구간이 끝나면 워드마크도 함께 지나가고 바로 푸터다.
    <section aria-label="대표 사진" className="relative" {...headerPhotoProps}>
      {hasPhotos ? (
        // 사진 묶음은 2.5s 동안 천천히 나타난다
        <div className="animate-photos-in">
          {photos.map((photo, index) => (
            <div key={photo.id} className="relative h-svh w-full">
              <SlotPicture image={photo} sizes="100vw" eager={index === 0} />
            </div>
          ))}
        </div>
      ) : (
        // 0장이면 흰 화면 가득 + 가운데 물결 표식, 워드마크는 --ink
        <div className="relative h-svh w-full">
          <EmptySlot />
        </div>
      )}
      <div className="pointer-events-none sticky bottom-0 z-[5] -mt-[100svh] flex h-svh items-end justify-center pb-[clamp(32px,7.5vw,77px)]">
        {hasPhotos ? (
          // 밝은 사진에서도 흰 글자가 읽히도록 아래 45% 그늘
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[45%] bg-linear-to-t from-(--scrim) to-transparent"
          />
        ) : null}
        {/* 글자 폭이 화면 폭의 약 79%가 되는 크기 (Cormorant 소문자 11자 ≈ 4.6em) */}
        <h1
          className={`relative whitespace-nowrap font-serif font-normal text-[17.2vw] leading-[0.8] ${hasPhotos ? 'text-on-photo' : 'text-ink'}`}
        >
          {WORDMARK}
        </h1>
      </div>
    </section>
  );
}
