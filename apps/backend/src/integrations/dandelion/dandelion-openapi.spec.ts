import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DandelionModule } from './dandelion.module';
import { DANDELION_V1_ROUTE } from './dandelion-constants';
import {
  buildDandelionOpenApi,
  DANDELION_OPENAPI_SOURCE,
  OPENAPI_SELF_PATH,
  OPENAPI_SERVICE_FIELD,
  type OpenApiDocument,
} from './dandelion-openapi';
import { DANDELION_SERVICE_KEY } from './dandelion-request';

type JsonObject = Record<string, unknown>;
type Operation = JsonObject & { operationId: string };

const METHODS = ['get', 'put', 'post', 'delete', 'patch'];

/** P1, C1~C12 (C8·C9는 한 작업). 단델리온이 소문자+밑줄로 바꿔 API 이름으로 쓴다. */
const CHOIDOLSANG_OPERATIONS = [
  'ping',
  'createInquiry',
  'updateInquiry',
  'changeInquiryStatus',
  'addInquiryRecord',
  'updateInquiryRecord',
  'createReservation',
  'updateReservation',
  'changeReservationStatus',
  'createConcept',
  'updateConcept',
  'deleteConcept',
];

function operationsOf(document: OpenApiDocument): [string, string, Operation][] {
  return Object.entries(document.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([method]) => METHODS.includes(method))
      .map(
        ([method, operation]) =>
          [path, method, operation as Operation] as [string, string, Operation],
      ),
  );
}

function hasServiceField(document: OpenApiDocument): boolean {
  return operationsOf(document).some(([, , operation]) => OPENAPI_SERVICE_FIELD in operation);
}

function collectRefs(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectRefs(item, found);
    }
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') {
        found.push(value);
      } else {
        collectRefs(value, found);
      }
    }
  }

  return found;
}

function resolveRef(document: OpenApiDocument, ref: string): unknown {
  if (!ref.startsWith('#/')) {
    return undefined;
  }

  let node: unknown = document;

  for (const key of ref.slice(2).split('/')) {
    if (!node || typeof node !== 'object' || !Object.hasOwn(node, key)) {
      return undefined;
    }

    node = (node as JsonObject)[key];
  }

  return node;
}

/** $ref 하나를 따라간다(스키마가 $ref면 그 대상). */
function deref(document: OpenApiDocument, node: unknown): JsonObject {
  const value = node as JsonObject;
  return typeof value.$ref === 'string' ? (resolveRef(document, value.$ref) as JsonObject) : value;
}

function requestSchema(document: OpenApiDocument, operation: Operation): JsonObject | undefined {
  const body = operation.requestBody as
    | { content?: { 'application/json'?: { schema?: unknown } } }
    | undefined;
  const schema = body?.content?.['application/json']?.schema;
  return schema === undefined ? undefined : deref(document, schema);
}

const choidolsang = buildDandelionOpenApi('choidolsang');
const goodplace = buildDandelionOpenApi('goodplace');

describe('dandelion OpenAPI document', () => {
  it('is OpenAPI 3.1 with a service on every operation', () => {
    expect(DANDELION_OPENAPI_SOURCE.openapi).toBe('3.1.0');

    for (const [path, method, operation] of operationsOf(DANDELION_OPENAPI_SOURCE)) {
      expect([path, method, operation[OPENAPI_SERVICE_FIELD]]).toEqual([
        path,
        method,
        expect.stringMatching(/^(any|choidolsang)$/),
      ]);
    }
  });

  it('documents every dandelion route with the same service as the controller', () => {
    const controllers: Type[] = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, DandelionModule);
    const routes = controllers.flatMap((controller) => {
      const base = String(Reflect.getMetadata(PATH_METADATA, controller)).replace(/^\/+/, '');
      const service = Reflect.getMetadata(DANDELION_SERVICE_KEY, controller);
      const prototype = controller.prototype as Record<string, unknown>;

      return Object.getOwnPropertyNames(prototype)
        .filter((name) => name !== 'constructor')
        .map((name) => prototype[name])
        .filter((handler) => Reflect.hasMetadata(METHOD_METADATA, handler as object))
        .map((handler) => {
          const sub = String(Reflect.getMetadata(PATH_METADATA, handler as object));
          const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler as object)];
          const full = `/${base}/${sub}`.replace(/\/+$/, '').replace(/\/+/g, '/');
          const path = full.slice(`/${DANDELION_V1_ROUTE}`.length).replace(/:([A-Za-z]+)/g, '{$1}');
          return `${method.toLowerCase()} ${path} ${service}`;
        });
    });
    const documented = operationsOf(DANDELION_OPENAPI_SOURCE).map(
      ([path, method, operation]) => `${method} ${path} ${operation[OPENAPI_SERVICE_FIELD]}`,
    );

    expect(documented.sort()).toEqual(routes.sort());
  });

  it('gives every operation a unique id, a Korean summary and a description', () => {
    const operations = operationsOf(DANDELION_OPENAPI_SOURCE).map(([, , operation]) => operation);
    const ids = operations.map((operation) => operation.operationId);

    expect(new Set(ids).size).toBe(ids.length);
    // 소문자+밑줄로 바꿔도 겹치지 않는다.
    const snake = ids.map((id) => id.replace(/([A-Z])/g, '_$1').toLowerCase());
    expect(new Set(snake).size).toBe(ids.length);

    for (const operation of operations) {
      expect(operation.operationId).toMatch(/^[a-z][A-Za-z]+$/);
      expect(operation.summary).toMatch(/[가-힣]/);
      expect(operation.description).toEqual(expect.any(String));
    }
  });

  it('serves P1 and C1~C12 to a choidolsang key without the document itself', () => {
    const ids = operationsOf(choidolsang).map(([, , operation]) => operation.operationId);

    expect(ids.sort()).toEqual([...CHOIDOLSANG_OPERATIONS].sort());
    expect(choidolsang.paths[OPENAPI_SELF_PATH]).toBeUndefined();
    expect(hasServiceField(choidolsang)).toBe(false);
  });

  it('serves only ping to a goodplace key', () => {
    expect(operationsOf(goodplace).map(([path, method]) => `${method} ${path}`)).toEqual([
      'post /ping',
    ]);
    expect(hasServiceField(goodplace)).toBe(false);
  });

  it('does not change the source document when filtering', () => {
    expect(DANDELION_OPENAPI_SOURCE.paths[OPENAPI_SELF_PATH]).toBeDefined();
    expect(hasServiceField(DANDELION_OPENAPI_SOURCE)).toBe(true);
  });

  it.each([
    ['choidolsang', choidolsang],
    ['goodplace', goodplace],
  ])('resolves every $ref inside the %s document', (_service, document) => {
    const refs = collectRefs(document);

    expect(refs.length).toBeGreaterThan(0);

    for (const ref of refs) {
      expect(ref).toMatch(/^#\/components\//);
      expect([ref, resolveRef(document, ref) !== undefined]).toEqual([ref, true]);
    }
  });

  it('marks the four dandelion context fields on the shared schemas', () => {
    const schemas = (choidolsang.components as { schemas: Record<string, JsonObject> }).schemas;
    const actor = schemas.Actor!.properties as Record<string, JsonObject>;
    const context = schemas.RunContext!.properties as Record<string, JsonObject>;

    expect(actor.id!['x-dandelion-context']).toBe('actor.id');
    expect(actor.name!['x-dandelion-context']).toBe('actor.name');
    expect(context.run_id!['x-dandelion-context']).toBe('run_id');
    expect(context.action_request_id!['x-dandelion-context']).toBe('action_request_id');
  });

  it('gives every operation a flat JSON body with actor and context, and a JSON 2xx response', () => {
    for (const [path, method, operation] of operationsOf(choidolsang)) {
      const schema = requestSchema(choidolsang, operation);
      const label = `${method} ${path}`;

      expect([label, schema?.type, schema?.allOf]).toEqual([label, 'object', undefined]);

      const properties = schema!.properties as Record<string, JsonObject>;
      expect([label, properties.actor, properties.context]).toEqual([
        label,
        { $ref: '#/components/schemas/Actor' },
        { $ref: '#/components/schemas/RunContext' },
      ]);

      for (const name of (schema!.required as string[] | undefined) ?? []) {
        expect([label, name, name in properties]).toEqual([label, name, true]);
      }

      const responses = operation.responses as Record<string, JsonObject>;
      const success = Object.keys(responses).filter((code) => /^2\d\d$/.test(code));
      expect([label, success.length]).toEqual([label, 1]);

      const content = responses[success[0]!]!.content as Record<string, JsonObject>;
      expect([label, deref(choidolsang, content['application/json']!.schema).type]).toEqual([
        label,
        'object',
      ]);
    }
  });

  it('keeps the reservation fields the same for create and update', () => {
    const schemas = (choidolsang.components as { schemas: Record<string, JsonObject> }).schemas;
    const create = schemas.ReservationCreateInput!.properties as JsonObject;
    const update = schemas.ReservationUpdateInput!.properties as JsonObject;
    const { inquiryId: _inquiryId, expectedInquiryStatus: _status, ...createFields } = create;
    const { expectedUpdatedAt: _updatedAt, ...updateFields } = update;

    expect(createFields).toEqual(updateFields);

    const createRequired = (schemas.ReservationCreateInput!.required as string[]).filter(
      (name) => name !== 'inquiryId' && name !== 'expectedInquiryStatus',
    );
    const updateRequired = (schemas.ReservationUpdateInput!.required as string[]).filter(
      (name) => name !== 'expectedUpdatedAt',
    );
    expect(createRequired.sort()).toEqual(updateRequired.sort());
  });

  it('stays well below 1MB', () => {
    expect(Buffer.byteLength(JSON.stringify(choidolsang))).toBeLessThan(1024 * 1024);
  });
});
