// 실행 이벤트(SSE) 중계 Route Handler (ADR-0021 4-2 S-A).
// next.config.ts의 /api/admin rewrite(외부 프록시)는 시간 한도·모아 보내기 때문에 긴 스트림이 끊길 수 있어,
// 이 경로만 여기서 백엔드에 fetch하고 응답 바이트를 버퍼링 없이 그대로 흘려 보낸다.
// - 브라우저 쿠키(관리자 세션)만 백엔드로 넘긴다. 단델리온 주소·키는 백엔드만 안다.
// - 연결 전 오류(JSON, 401·403·404·429·503 등)는 상태 코드·본문·Retry-After를 그대로 넘긴다.
// - 브라우저가 끊으면 request.signal로 위쪽(백엔드) 연결도 끊는다.
// - 서비스 권한은 백엔드(AdminSessionGuard + RequireAdminService)가 강제한다. 여기 검사는 주소 모양만 본다.
// rewrite는 fallback이라 이 파일 라우트가 먼저 잡힌다(next.config.ts).

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SERVICES = new Set(['choidolsang', 'goodplace']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** next.config.ts env로 빌드 때 들어간다. 없으면 로컬 백엔드 */
const BACKEND_API_URL = (process.env.BACKEND_API_URL ?? 'http://127.0.0.1:4001').replace(/\/$/, '');

const SSE_HEADERS = {
  'Cache-Control': 'no-store, no-transform',
  'Content-Type': 'text/event-stream; charset=utf-8',
  'X-Accel-Buffering': 'no',
} as const;

function jsonError(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { headers: { 'Cache-Control': 'no-store' }, status },
  );
}

// biome-ignore lint/style/useNamingConvention: Route Handler는 HTTP 메서드 이름으로 내보낸다.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ service: string; runId: string }> },
): Promise<Response> {
  const { service, runId } = await params;

  if (!SERVICES.has(service) || !UUID_PATTERN.test(runId)) {
    return jsonError(
      400,
      'agent_invalid_request',
      '요청을 보낼 수 없습니다. 내용을 확인해 주세요.',
    );
  }

  const headers = new Headers([['Accept', 'text/event-stream']]);
  const cookie = request.headers.get('cookie');

  if (cookie) {
    headers.set('Cookie', cookie);
  }

  let upstream: Response;

  try {
    upstream = await fetch(
      `${BACKEND_API_URL}/admin/${service}/agent/runs/${encodeURIComponent(runId)}/events`,
      { cache: 'no-store', headers, redirect: 'manual', signal: request.signal },
    );
  } catch {
    if (request.signal.aborted) {
      // 브라우저가 이미 떠났다. 받을 사람이 없다.
      return new Response(null, { status: 499 });
    }

    return jsonError(
      502,
      'agent_upstream_error',
      '에이전트가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요.',
    );
  }

  const contentType = upstream.headers.get('content-type') ?? '';

  // 연결 전 오류(JSON)는 그대로 넘긴다.
  if (!upstream.ok || !contentType.startsWith('text/event-stream') || !upstream.body) {
    const errorHeaders = new Headers({ 'Cache-Control': 'no-store' });
    const retryAfter = upstream.headers.get('retry-after');

    if (contentType) {
      errorHeaders.set('Content-Type', contentType);
    }

    if (retryAfter) {
      errorHeaders.set('Retry-After', retryAfter);
    }

    return new Response(upstream.body, { headers: errorHeaders, status: upstream.status });
  }

  // 위쪽 바이트를 그대로 흘린다. 브라우저가 끊으면 Next가 이 스트림을 취소하고, 그 취소가 위쪽 fetch까지 간다.
  return new Response(upstream.body, { headers: SSE_HEADERS, status: 200 });
}
