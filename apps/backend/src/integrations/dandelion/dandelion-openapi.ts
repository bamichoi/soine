// 단델리온이 읽는 연동 API 명세 (GET /openapi.json, Issue #54).
// 원본은 packages/api-contract/dandelion.openapi.yaml이고, scripts/dandelion-openapi.mjs가 만든 JSON을 import한다.
// import한 JSON은 nest build가 dist에 함께 넣는다(런타임에 YAML 파서를 쓰지 않는다).

import type { DandelionServiceName } from './dandelion-constants';
import generatedDocument from './openapi/dandelion-openapi.generated.json';

/** 작업마다 어느 서비스 키에 보일지(`any` = 두 서비스 모두). 거른 뒤 응답에서는 지운다. */
export const OPENAPI_SERVICE_FIELD = 'x-soine-service';
/** 명세 문서 자신. 액션이 아니므로 돌려주는 목록에서 뺀다. */
export const OPENAPI_SELF_PATH = '/openapi.json';

const HTTP_METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);

type JsonObject = Record<string, unknown>;
export type OpenApiDocument = JsonObject & { paths: Record<string, JsonObject> };

/** 저장소 YAML을 그대로 바꾼 문서(거르기 전) */
export const DANDELION_OPENAPI_SOURCE = generatedDocument as unknown as OpenApiDocument;

/**
 * 키의 서비스가 쓸 수 있는 작업만 남긴다. `x-soine-service`가 없거나 다른 서비스인 작업은 뺀다(모르면 숨긴다).
 * 경로에 남는 작업이 없으면 경로도 뺀다. components는 그대로 둔다(남은 작업의 $ref가 깨지지 않게).
 * 사람이 확정해야 함: 어떤 서비스 키에 어떤 작업을 보여 줄지(거르기 기준).
 */
export function buildDandelionOpenApi(
  service: DandelionServiceName,
  source: OpenApiDocument = DANDELION_OPENAPI_SOURCE,
): OpenApiDocument {
  const document = structuredClone(source);
  const paths: Record<string, JsonObject> = {};

  for (const [path, item] of Object.entries(document.paths)) {
    if (path === OPENAPI_SELF_PATH) {
      continue;
    }

    const kept: JsonObject = {};
    let hasOperation = false;

    for (const [key, value] of Object.entries(item)) {
      if (!HTTP_METHODS.has(key)) {
        kept[key] = value;
        continue;
      }

      const operation = value as JsonObject;
      const allowed = operation[OPENAPI_SERVICE_FIELD];

      if (allowed !== 'any' && allowed !== service) {
        continue;
      }

      delete operation[OPENAPI_SERVICE_FIELD];
      kept[key] = operation;
      hasOperation = true;
    }

    if (hasOperation) {
      paths[path] = kept;
    }
  }

  document.paths = paths;
  return document;
}
