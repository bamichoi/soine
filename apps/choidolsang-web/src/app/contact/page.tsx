import type { Metadata } from 'next';
import { KakaoInquiryButton } from '@/components/external-links';
import { PageHead } from '@/components/page-head';
import { SlotPicture } from '@/components/slot-picture';
import { CONTACT_COPY } from '@/content/site';
import { getSlot } from '@/lib/slots';

export const metadata: Metadata = {
  title: '문의',
};

export default async function ContactPage() {
  const side = await getSlot('contact-side');

  return (
    <>
      <PageHead title="Contact" />
      <div className={`grid gap-10 pb-20 ${side ? 'md:grid-cols-2 md:gap-5' : ''}`}>
        <div className="px-(--gutter)">
          <KakaoInquiryButton label="카카오톡 채널로 문의" blockOnMobile>
            카카오톡으로 문의
          </KakaoInquiryButton>
          <p className="mt-3 text-[13px] text-muted">{CONTACT_COPY.replyHours}</p>
        </div>
        {side ? (
          <div className="relative aspect-[2/3] w-full md:order-first">
            <SlotPicture image={side} sizes="(min-width: 768px) 50vw, 100vw" />
          </div>
        ) : null}
      </div>
    </>
  );
}
