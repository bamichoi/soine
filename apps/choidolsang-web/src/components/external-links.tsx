import type { ReactNode } from 'react';
import { EXTERNAL_LINKS } from '@/content/site';
import { DISABLED_BUTTON, OUTLINE_BUTTON } from './button-styles';
import { Icon } from './icon';

type ExternalTextLinkProps = {
  href: string;
  /** 스크린 리더용 이름. 뒤에 "(새 창)"을 붙인다. */
  label: string;
  className?: string;
  children: ReactNode;
};

/** 새 창으로 여는 외부 링크. 주소가 비어 있으면 그리지 않는다. */
export function ExternalTextLink({ href, label, className, children }: ExternalTextLinkProps) {
  if (href === '') {
    return null;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (새 창)`}
      className={className}
    >
      {children}
    </a>
  );
}

type KakaoInquiryButtonProps = {
  children: ReactNode;
  /** 스크린 리더용 이름 (새 창 안내는 자동으로 붙는다) */
  label: string;
  /** 모바일에서 가로 꽉 채울지 */
  blockOnMobile?: boolean;
};

/**
 * 카카오톡 채널 문의 버튼 (1px 검정 테두리 + 말풍선).
 * 채널 주소가 아직 없으면 누를 수 없는 버튼으로 보인다.
 */
export function KakaoInquiryButton({ children, label, blockOnMobile }: KakaoInquiryButtonProps) {
  const width = blockOnMobile ? 'w-full md:w-auto' : '';
  const href = EXTERNAL_LINKS.kakaoChannel;
  if (href === '') {
    return (
      <button
        type="button"
        disabled
        aria-label={`${label} (카카오톡 채널 준비 중)`}
        className={`${DISABLED_BUTTON} ${width}`}
      >
        <Icon name="chat" className="size-4" />
        {children}
      </button>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (새 창)`}
      className={`${OUTLINE_BUTTON} ${width}`}
    >
      <Icon name="chat" className="size-4" />
      {children}
    </a>
  );
}
