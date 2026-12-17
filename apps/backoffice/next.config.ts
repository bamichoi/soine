import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const backendApiUrl = (process.env.BACKEND_API_URL ?? 'http://127.0.0.1:4001').replace(/\/$/, '');

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  // 실행 이벤트(SSE) Route Handler가 백엔드 주소를 쓴다. 운영 이미지는 빌드 때만 BACKEND_API_URL이 있으므로
  // rewrite와 같이 빌드 때 값을 넣는다(서버 코드에서만 읽는다).
  env: {
    // biome-ignore lint/style/useNamingConvention: 환경변수 이름 그대로 쓴다.
    BACKEND_API_URL: backendApiUrl,
  },
  // rewrite 프록시의 기본 시간 한도는 30초다. 지표 자동 생성(F5)은 백엔드가 단델리온을 최대 30초 기다리므로
  // 프록시가 먼저 끊지 않게 늘린다(ADR-0023 2).
  // 포트폴리오 사진 업로드(ADR-0031)는 한 장 30MB까지라, rewrite 프록시가 본문을 담아 두는 한도(기본 10MB)를
  // 30MB + multipart 머리말보다 조금 크게 둔다. 넘으면 앞부분만 넘어가므로 백엔드 30MB 한도(413)가 먼저 걸리게 한다.
  experimental: {
    proxyClientMaxBodySize: '32mb',
    proxyTimeout: 40_000,
  },
  // 웹 푸시 서비스 워커·manifest (ADR-0027 9절 6). 서비스 워커는 늘 새로 받아 옛 코드가 남지 않게 한다.
  headers() {
    return Promise.resolve([
      {
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
        source: '/sw.js',
      },
      {
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
        source: '/manifest.webmanifest',
      },
    ]);
  },
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  // 서비스 이름을 끼루에서 굿플레이스로 바꿨다(ADR-0010). 예전 북마크 주소를 새 주소로 넘긴다.
  redirects() {
    return Promise.resolve([
      {
        destination: '/goodplace/:path*',
        permanent: true,
        source: '/kkiru/:path*',
      },
    ]);
  },
  // fallback: 파일·동적 라우트를 먼저 본 뒤에 적용한다. 배열(afterFiles)로 두면 동적 라우트보다 먼저 잡혀
  // 실행 이벤트 Route Handler(app/api/admin/[service]/agent/runs/[runId]/events)를 가로챈다(ADR-0021 4-2 S-A).
  rewrites() {
    return Promise.resolve({
      afterFiles: [],
      beforeFiles: [],
      fallback: [
        {
          destination: `${backendApiUrl}/admin/:path*`,
          source: '/api/admin/:path*',
        },
      ],
    });
  },
};

export default nextConfig;
