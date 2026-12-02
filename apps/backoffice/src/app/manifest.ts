// biome-ignore-all lint/style/useNamingConvention: Web App Manifest 필드 이름(background_color 등)을 그대로 쓴다.
import type { MetadataRoute } from 'next';

// 홈 화면 앱 (ADR-0027 6-2, docs/design/web-push.md 7절). 두 서비스 공용 앱 하나.
// 아이폰은 홈 화면에 추가한 앱에서만 웹 푸시를 받는다. 앱을 열면 / → 로그인 또는 권한 있는 첫 서비스.
// 아이콘 원본: docs/design/web-push-assets/app-icon-any.svg, app-icon-maskable.svg
export default function manifest(): MetadataRoute.Manifest {
  return {
    background_color: '#f4f6f9',
    display: 'standalone',
    icons: [
      { purpose: 'any', sizes: '192x192', src: '/images/app/app-192.png', type: 'image/png' },
      { purpose: 'any', sizes: '512x512', src: '/images/app/app-512.png', type: 'image/png' },
      {
        purpose: 'maskable',
        sizes: '192x192',
        src: '/images/app/app-maskable-192.png',
        type: 'image/png',
      },
      {
        purpose: 'maskable',
        sizes: '512x512',
        src: '/images/app/app-maskable-512.png',
        type: 'image/png',
      },
    ],
    lang: 'ko',
    name: '소이네',
    scope: '/',
    short_name: '소이네',
    start_url: '/',
    theme_color: '#f4f6f9',
  };
}
