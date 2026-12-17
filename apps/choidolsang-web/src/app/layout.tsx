import type { Metadata } from 'next';
import { Cormorant_Garamond } from 'next/font/google';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { SITE_DESCRIPTION, SITE_NAME } from '@/content/site';
import { getSlot, getSlotGroup } from '@/lib/slots';
import './globals.css';

// 영문 세리프: 홈 워드마크에만 쓴다
const cormorant = Cormorant_Garamond({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-cormorant',
});

// 본문·라벨·버튼 전체(한글·영문): Pretendard Regular 400 한 가지 (명세 10-2).
// 자체 호스팅(pretendard 패키지). 굵기를 하나만 쓰므로 가변 글꼴 대신 Regular 파일만 싣는다.
// 파일이 커서(약 750KB) 미리 받기는 끄고 swap으로 시스템 글꼴 뒤에 바꿔 끼운다.
const pretendard = localFont({
  src: '../../node_modules/pretendard/dist/web/static/woff2/Pretendard-Regular.woff2',
  weight: '400',
  style: 'normal',
  display: 'swap',
  preload: false,
  variable: '--font-pretendard',
});

function siteUrl(): URL | undefined {
  const value = process.env.NEXT_PUBLIC_SITE_URL;
  if (!value) {
    return undefined;
  }
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  // 공유 미리보기: site-og, 없으면 home-feature 첫 장 (명세 5-3)
  const og = (await getSlot('site-og')) ?? (await getSlotGroup('home-feature'))[0] ?? null;
  return {
    metadataBase: siteUrl(),
    title: { default: SITE_NAME, template: `${SITE_NAME} · %s` },
    description: SITE_DESCRIPTION,
    openGraph: {
      siteName: SITE_NAME,
      title: SITE_NAME,
      description: SITE_DESCRIPTION,
      locale: 'ko_KR',
      type: 'website',
      images: og ? [{ url: og.src, width: 1200, height: 630, alt: SITE_NAME }] : undefined,
    },
  };
}

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="ko" className={`${cormorant.variable} ${pretendard.variable}`}>
      <body>
        <a
          href="#main"
          className="caps-label sr-only bg-paper p-2 text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
        >
          본문으로 건너뛰기
        </a>
        <SiteHeader />
        {/* biome-ignore lint/correctness/useUniqueElementIds: 루트 레이아웃에 한 번만 있는 건너뛰기 링크 대상이다 */}
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
