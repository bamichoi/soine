import type { Metadata } from 'next';
import { CtaBand } from '@/components/cta-band';
import { HEADER_PHOTO_ATTR } from '@/components/navigation';
import { PageHead } from '@/components/page-head';
import { SlotPicture } from '@/components/slot-picture';
import { ABOUT_STORIES } from '@/content/site';
import type { SingleSlotKey } from '@/lib/image-slots';
import { getSlot } from '@/lib/slots';

export const metadata: Metadata = {
  title: '소개',
};

const STORY_SLOTS: SingleSlotKey[] = ['about-story-1', 'about-story-2'];

export default async function AboutPage() {
  const [hero, ...storyPhotos] = await Promise.all([
    getSlot('about-hero'),
    ...STORY_SLOTS.map((key) => getSlot(key)),
  ]);

  return (
    <>
      {/* 사진이 없으면 영역을 없애고 제목부터 시작한다 */}
      {hero ? (
        <div className="relative h-[80svh] w-full" {...{ [HEADER_PHOTO_ATTR]: '' }}>
          <SlotPicture image={hero} sizes="100vw" eager />
        </div>
      ) : null}
      <PageHead title="About" afterPhoto={Boolean(hero)} />

      {ABOUT_STORIES.map((story, index) => {
        const photo = storyPhotos[index] ?? null;
        const reverse = index % 2 === 1;
        return (
          <section
            key={story.title}
            aria-labelledby={`about-story-${index}`}
            className={`mx-auto grid max-w-[1200px] gap-12 px-(--gutter) py-14 md:py-20 ${photo ? 'md:grid-cols-2 md:items-center md:gap-16' : ''}`}
          >
            <div className={reverse && photo ? 'md:order-2' : ''}>
              <h2 id={`about-story-${index}`} className="mb-5 font-serif text-[32px] leading-[1.2]">
                {story.title}
              </h2>
              {story.paragraphs.map((paragraph) => (
                <p key={paragraph} className="mb-4 max-w-[30em]">
                  {paragraph}
                </p>
              ))}
            </div>
            {photo ? (
              <div className="relative aspect-[4/5] w-full">
                <SlotPicture image={photo} sizes="(min-width: 768px) 50vw, 100vw" />
              </div>
            ) : null}
          </section>
        );
      })}

      <CtaBand />
    </>
  );
}
