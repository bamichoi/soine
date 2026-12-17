import type { Metadata } from 'next';
import { Cormorant_Garamond, Gowun_Batang } from 'next/font/google';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { SITE_DESCRIPTION, SITE_NAME } from '@/content/site';
import { getSlot, getSlotGroup } from '@/lib/slots';
import './globals.css';

// 영문 세리프: 워드마크·제목·메뉴 큰 글자
const cormorant = Cormorant_Garamond({
  weight: '400',
  style: ['normal', 'italic'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-cormorant',
});

// 한글 세리프: 세리프 자리에 한글이 올 때 (소제목 등). 한글 글자 파일은 크므로 미리 받지 않는다.
const gowunBatang = Gowun_Batang({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-gowun-batang',
});

// 본문·라벨·버튼. 자체 호스팅(pretendard 패키지의 가변 글꼴)
const pretendard = localFont({
  src: '../../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2',
  weight: '45 920',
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
    <html
      lang="ko"
      className={`${cormorant.variable} ${gowunBatang.variable} ${pretendard.variable}`}
    >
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
