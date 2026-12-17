import type { Metadata } from 'next';
import { SlotPicture } from '@/components/slot-picture';
import { ABOUT_INTRO, BUSINESS_INFO, EXTERNAL_LINKS } from '@/content/site';
import { getSlot } from '@/lib/slots';

export const metadata: Metadata = {
  title: '소개',
};

// 참고 사이트 About 구성 (명세 10-5): 위에 소개 글 20px, 아래 사진 + 오른쪽 연락처 14px.
export default async function AboutPage() {
  const photo = await getSlot('about-hero');
  const email = BUSINESS_INFO.find((item) => item.label === '이메일')?.value ?? '';

  return (
    <div className="pt-[140px] pb-20">
      <h1 className="sr-only">About</h1>
      <div className="px-(--gutter) text-[20px] leading-[28px]">
        {ABOUT_INTRO.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>

      <div className="mt-[120px] flex flex-col gap-5 md:flex-row">
        {photo ? (
          <div className="relative aspect-[738/531] w-full md:w-[72%]">
            <SlotPicture image={photo} sizes="(min-width: 768px) 72vw, 100vw" />
          </div>
        ) : null}
        <dl className="flex flex-col gap-[23px] px-(--gutter) text-[14px] leading-[1.3] md:pt-[25px] md:pl-0">
          {EXTERNAL_LINKS.instagram === '' ? null : (
            <div>
              <dt className="uppercase">Instagram</dt>
              <dd>
                <a href={EXTERNAL_LINKS.instagram} target="_blank" rel="noopener noreferrer">
                  <span className="link-underline">
                    {EXTERNAL_LINKS.instagram
                      .replace(/^https?:\/\/(www\.)?instagram\.com\//, '@')
                      .replace(/\/$/, '')}
                  </span>
                </a>
              </dd>
            </div>
          )}
          {EXTERNAL_LINKS.kakaoChannel === '' ? null : (
            <div>
              <dt className="uppercase">Kakao Channel</dt>
              <dd>
                <a href={EXTERNAL_LINKS.kakaoChannel} target="_blank" rel="noopener noreferrer">
                  <span className="link-underline">카카오톡 채널</span>
                </a>
              </dd>
            </div>
          )}
          <div>
            <dt className="uppercase">Business Contact</dt>
            <dd>{email}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
