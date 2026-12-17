import { BUSINESS_INFO, EXTERNAL_LINKS, SITE_NAME, WORDMARK } from '@/content/site';
import { ExternalTextLink } from './external-links';

/** 푸터 (명세 2-4) */
export function SiteFooter() {
  return (
    <footer className="border-line border-t px-(--gutter) pt-10 pb-12 text-[11px] text-muted leading-[1.9]">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="mb-4 font-serif text-[22px] text-ink leading-none">{WORDMARK}</p>
          <address className="max-w-[44em] not-italic">
            {BUSINESS_INFO.map((item) => (
              <span key={item.label} className="mr-3 inline-block whitespace-nowrap">
                {item.label} {item.value}
              </span>
            ))}
          </address>
        </div>
        <div className="caps-label flex gap-5 text-ink">
          <ExternalTextLink
            href={EXTERNAL_LINKS.instagram}
            label="인스타그램"
            className="inline-flex min-h-11 items-center"
          >
            Instagram
          </ExternalTextLink>
          <ExternalTextLink
            href={EXTERNAL_LINKS.kakaoChannel}
            label="카카오톡 채널"
            className="inline-flex min-h-11 items-center"
          >
            KakaoTalk
          </ExternalTextLink>
        </div>
      </div>
      <p className="mt-6">© {SITE_NAME}</p>
    </footer>
  );
}
