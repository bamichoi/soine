// 단델리온이 읽는 연동 API 명세 (GET /<서비스>/openapi.json, Issue #54·#57).
// 원본은 packages/api-contract/dandelion.openapi.yaml이고, scripts/dandelion-openapi.mjs가 만든 JSON을 import한다.
// import한 JSON은 nest build가 dist에 함께 넣는다(런타임에 YAML 파서를 쓰지 않는다).
//
// 단델리온은 servers를 보지 않고 `<기본 URL>/integrations/dandelion/v1` + paths 키로 요청을 만든다.
// 그래서 paths 키는 v1 뒤 전체 경로다(예: `/choidolsang/inquiries`, 공용은 `/ping`).

import { DANDELION_SERVICES, type DandelionServiceName } from './dandelion-constants';
import generatedDocument from './openapi/dandelion-openapi.generated.json';

/** 두 서비스 키 모두에 보이는 공용 경로. 여기 없는 경로는 `/<서비스>/` 접두사로만 보인다. */
export const OPENAPI_SHARED_PATHS: ReadonlySet<string> = new Set(['/ping']);
/** 명세 문서 자신(서비스마다 하나, 경로 인자 service). 액션이 아니므로 돌려주는 목록에서 뺀다. */
export const OPENAPI_SELF_PATH = '/{service}/openapi.json';

type JsonObject = Record<string, unknown>;
export type OpenApiDocument = JsonObject & { paths: Record<string, JsonObject> };

/** 저장소 YAML을 그대로 바꾼 문서(거르기 전) */
export const DANDELION_OPENAPI_SOURCE = generatedDocument as unknown as OpenApiDocument;

/**
 * 경로의 서비스. `/<서비스>/...`면 그 서비스, 공용 경로면 'any', 둘 다 아니면 null(어느 키에도 보이지 않는다).
 * 명세 문서 자신은 null이다.
 */
export function openApiPathService(path: string): DandelionServiceName | 'any' | null {
  if (OPENAPI_SHARED_PATHS.has(path)) {
    return 'any';
  }

  return DANDELION_SERVICES.find((service) => path.startsWith(`/${service}/`)) ?? null;
}

/**
 * 서비스별 문서를 만든다. 경로 접두사가 `/<그 서비스>/`인 작업과 공용 경로(`/ping`)만 남긴다.
 * 다른 서비스 경로, 명세 문서 자신, 접두사도 공용도 아닌 경로는 뺀다(모르면 숨긴다).
 * components는 그대로 둔다(남은 작업의 $ref가 깨지지 않게).
 * 사람이 확정해야 함: 어떤 서비스 키에 어떤 작업을 보여 줄지(거르기 기준).
 */
export function buildDandelionOpenApi(
  service: DandelionServiceName,
  source: OpenApiDocument = DANDELION_OPENAPI_SOURCE,
): OpenApiDocument {
  const document = structuredClone(source);
  const paths: Record<string, JsonObject> = {};

  for (const [path, item] of Object.entries(document.paths)) {
    const owner = openApiPathService(path);

    if (owner === 'any' || owner === service) {
      paths[path] = item;
    }
  }

  document.paths = paths;
  return document;
}
