import { BUSINESS_INFO, EXTERNAL_LINKS, WORDMARK } from '@/content/site';
import { ExternalTextLink } from './external-links';

/** 푸터 (명세 2-4, 2026-12-17 변경): 흰 바탕, 작은 사업자 정보 줄, 맨 아래 저작권·인스타그램 */
export function SiteFooter() {
  return (
    <footer className="bg-paper px-(--gutter) py-5 text-ink">
      <address className="text-[10px] not-italic leading-[1.6]">
        {BUSINESS_INFO.map((item, index) => (
          <span key={item.label} className="inline-block whitespace-nowrap">
            {index > 0 ? <span aria-hidden="true">&nbsp;|&nbsp;</span> : null}
            {item.label}: {item.value}
          </span>
        ))}
      </address>
      <div className="mt-5 flex items-center justify-between gap-4">
        <p className="text-[12px]">© {WORDMARK}</p>
        <ExternalTextLink
          href={EXTERNAL_LINKS.instagram}
          label="인스타그램"
          className="inline-flex min-h-6 items-center text-[9px] uppercase"
        >
          <span className="link-underline">Instagram</span>
        </ExternalTextLink>
      </div>
    </footer>
  );
}
