import type { Metadata } from 'next';
import { KakaoInquiryButton } from '@/components/external-links';
import { SlotPicture } from '@/components/slot-picture';
import { CONTACT_COPY } from '@/content/site';
import { getSlot } from '@/lib/slots';

export const metadata: Metadata = {
  title: '문의',
};

export default async function ContactPage() {
  const side = await getSlot('contact-side');

  return (
    <div className={`grid min-h-svh ${side ? 'md:grid-cols-2' : ''}`}>
      {side ? (
        <div className="relative min-h-[56svh] w-full md:min-h-svh">
          <SlotPicture image={side} sizes="(min-width: 768px) 50vw, 100vw" eager />
        </div>
      ) : null}
      <div
        className={`flex flex-col justify-center px-(--gutter) pb-20 ${side ? 'pt-14 md:px-16 md:py-0' : 'mx-auto w-full max-w-[40em] pt-[calc(var(--header-h)+64px)]'}`}
      >
        <h1 className="mb-5 font-serif text-[clamp(40px,7vw,72px)] leading-none">Contact</h1>
        <p className="mb-8 max-w-[26em]">{CONTACT_COPY.lead}</p>
        <ol className="mb-10 text-sm">
          {CONTACT_COPY.steps.map((step, index) => (
            <li key={step} className="flex gap-4 border-line border-t py-2.5">
              <span aria-hidden="true" className="pt-0.5 text-muted text-xs">
                {String(index + 1).padStart(2, '0')}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <div>
          <KakaoInquiryButton label="카카오톡 채널로 문의" blockOnMobile>
            카카오톡으로 문의
          </KakaoInquiryButton>
        </div>
        <p className="mt-4 text-[13px] text-muted">{CONTACT_COPY.replyHours}</p>
      </div>
    </div>
  );
}
