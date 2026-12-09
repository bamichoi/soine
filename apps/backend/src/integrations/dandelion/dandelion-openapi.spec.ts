import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DandelionModule } from './dandelion.module';
import { DANDELION_SERVICES, DANDELION_V1_ROUTE } from './dandelion-constants';
import {
  buildDandelionOpenApi,
  DANDELION_OPENAPI_SOURCE,
  OPENAPI_SELF_PATH,
  type OpenApiDocument,
  openApiPathService,
} from './dandelion-openapi';
import { DANDELION_SERVICE_KEY } from './dandelion-request';

type JsonObject = Record<string, unknown>;
type Operation = JsonObject & { operationId: string };

const METHODS = ['get', 'put', 'post', 'delete', 'patch'];

/** P1, C1~C15 (C8·C9는 한 작업, C13~C15는 ADR-0029). 단델리온이 소문자+밑줄로 바꿔 API 이름으로 쓴다. */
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
  'addReservationExpense',
  'updateReservationExpense',
  'deleteReservationExpense',
  'createConcept',
  'updateConcept',
  'deleteConcept',
];

/** P1, G1~G18 (G15·G16은 한 작업, ADR-0022 4-2, G17·G18은 ADR-0026). 초이돌상 operationId와 겹치지 않는다. */
const GOODPLACE_OPERATIONS = [
  'ping',
  'createCustomer',
  'updateCustomer',
  'createListing',
  'updateListing',
  'createMeeting',
  'updateMeeting',
  'addMeetingRecord',
  'updateMeetingRecord',
  'addMeetingListing',
  'removeMeetingListing',
  'stopMeeting',
  'resumeMeeting',
  'addMeetingSchedule',
  'updateMeetingSchedule',
  'createContract',
  'updateContract',
  'changeContractStatus',
];

/** 굿플레이스 금액 속성(만원 단위, ADR-0022 사실 1) */
const MANWON_PROPERTIES = new Set([
  'rent',
  'deposit',
  'premium',
  'desiredRent',
  'maxDeposit',
  'maxPremium',
  'downPayment',
  'balance',
  'commission',
]);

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

/** `{service}` 경로 인자는 서비스마다 하나씩 펼친다(명세 문서 자신). 서비스는 펼친 경로로 정한다. */
function documentedRoutes(document: OpenApiDocument): string[] {
  return operationsOf(document).flatMap(([path, method]) => {
    const paths = path.includes('{service}')
      ? DANDELION_SERVICES.map((service) => path.replace('{service}', service))
      : [path];

    return paths.map((expanded) => `${method} ${expanded} ${openApiPathService(expanded)}`);
  });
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
  it('is OpenAPI 3.1 with every path under a service prefix, shared, or the document itself', () => {
    expect(DANDELION_OPENAPI_SOURCE.openapi).toBe('3.1.0');
    // 단델리온은 servers를 보지 않고 기본 URL(/integrations/dandelion/v1) + paths 키로 요청을 만든다.
    const servers = DANDELION_OPENAPI_SOURCE.servers as { url: string }[];

    expect(servers.length).toBeGreaterThan(0);
    for (const server of servers) {
      expect(server.url).toMatch(/\/integrations\/dandelion\/v1$/);
    }

    for (const path of Object.keys(DANDELION_OPENAPI_SOURCE.paths)) {
      expect([path, path === OPENAPI_SELF_PATH || openApiPathService(path) !== null]).toEqual([
        path,
        true,
      ]);
    }
  });

  it.each([
    ['choidolsang', choidolsang],
    ['goodplace', goodplace],
  ])('keys every %s path as /ping or /<service>/... (full path after /v1)', (service, document) => {
    for (const path of Object.keys(document.paths)) {
      expect([path, path === '/ping' || path.startsWith(`/${service}/`)]).toEqual([path, true]);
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

    expect(documentedRoutes(DANDELION_OPENAPI_SOURCE).sort()).toEqual(routes.sort());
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

  it('serves P1 and C1~C15 to a choidolsang key without the document itself', () => {
    const ids = operationsOf(choidolsang).map(([, , operation]) => operation.operationId);

    expect(ids.sort()).toEqual([...CHOIDOLSANG_OPERATIONS].sort());
    expect(Object.keys(choidolsang.paths).some((path) => path.endsWith('/openapi.json'))).toBe(
      false,
    );
    expect(Object.keys(choidolsang.paths).filter((path) => path !== '/ping')).toEqual(
      expect.arrayContaining(['/choidolsang/inquiries', '/choidolsang/concepts/{conceptId}']),
    );
  });

  it('serves P1 and G1~G18 to a goodplace key without the document itself', () => {
    const ids = operationsOf(goodplace).map(([, , operation]) => operation.operationId);

    expect(ids.sort()).toEqual([...GOODPLACE_OPERATIONS].sort());
    expect(Object.keys(goodplace.paths).some((path) => path.endsWith('/openapi.json'))).toBe(false);
    expect(Object.keys(goodplace.paths).some((path) => path.startsWith('/choidolsang/'))).toBe(
      false,
    );
    expect(Object.keys(choidolsang.paths).some((path) => path.startsWith('/goodplace/'))).toBe(
      false,
    );
    expect(Object.keys(goodplace.paths)).toEqual(
      expect.arrayContaining([
        '/goodplace/customers',
        '/goodplace/meetings/{meetingId}/listings/{listingId}',
        '/goodplace/contracts/{contractId}/status',
      ]),
    );
  });

  it('marks C15 as an irreversible physical delete and lists it with the irreversible actions', () => {
    const remove = choidolsang.paths[
      '/choidolsang/reservations/{reservationId}/expenses/{expenseId}'
    ]!.delete as Operation & { description: string };
    const info = choidolsang.info as { description: string };

    expect(remove.description).toContain('되돌릴 수 없다');
    expect(remove.description).toContain('물리 삭제');
    expect(info.description).toContain('예약 지출 지우기(C15');
  });

  it('marks G13, G15 and G16 as irreversible and G10 as a physical delete', () => {
    const operation = (path: string, method: string) =>
      goodplace.paths[path]![method] as Operation & { description: string };

    expect(operation('/goodplace/contracts', 'post').description).toContain('되돌릴 수 없다');
    expect(operation('/goodplace/contracts/{contractId}/status', 'post').description).toContain(
      '되돌릴 수 없다',
    );
    expect(
      operation('/goodplace/meetings/{meetingId}/listings/{listingId}', 'delete').description,
    ).toContain('물리 삭제');
  });

  it('says 만원 단위 on every goodplace amount property', () => {
    const found: string[] = [];

    for (const [path, method, operation] of operationsOf(goodplace)) {
      const schema = requestSchema(goodplace, operation);
      const properties = (schema?.properties ?? {}) as Record<string, JsonObject>;

      for (const [name, property] of Object.entries(properties)) {
        if (MANWON_PROPERTIES.has(name)) {
          found.push(`${method} ${path} ${name}`);
          expect([path, name, property.description]).toEqual([
            path,
            name,
            expect.stringContaining('만원 단위'),
          ]);
        }
      }
    }

    // 매물(G3·G4) 3개 + 미팅(G5·G6) 3개 + 계약(G13·G14) 6개
    expect(found).toHaveLength(2 * 3 + 2 * 3 + 2 * 6);
  });

  it('hides paths that are neither shared nor under the key service', () => {
    const source = {
      ...DANDELION_OPENAPI_SOURCE,
      paths: {
        '/choidolsang/x': { post: { operationId: 'a' } },
        '/goodplace/x': { post: { operationId: 'b' } },
        '/unknown': { post: { operationId: 'c' } },
        '/choidolsangx/y': { post: { operationId: 'd' } },
        '/ping': { post: { operationId: 'ping' } },
        [OPENAPI_SELF_PATH]: { get: { operationId: 'getOpenApiDocument' } },
      },
    } as OpenApiDocument;

    expect(Object.keys(buildDandelionOpenApi('choidolsang', source).paths).sort()).toEqual([
      '/choidolsang/x',
      '/ping',
    ]);
    expect(Object.keys(buildDandelionOpenApi('goodplace', source).paths).sort()).toEqual([
      '/goodplace/x',
      '/ping',
    ]);
  });

  it('does not change the source document when filtering', () => {
    expect(DANDELION_OPENAPI_SOURCE.paths[OPENAPI_SELF_PATH]).toBeDefined();
    expect(DANDELION_OPENAPI_SOURCE.paths['/choidolsang/inquiries']).toBeDefined();
  });

  it('keeps operationId and the x-dandelion-context marks unchanged after filtering', () => {
    expect(choidolsang.paths['/ping']).toEqual(DANDELION_OPENAPI_SOURCE.paths['/ping']);
    expect(choidolsang.components).toEqual(DANDELION_OPENAPI_SOURCE.components);
    expect(goodplace.components).toEqual(DANDELION_OPENAPI_SOURCE.components);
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

  it.each([
    ['choidolsang', choidolsang],
    ['goodplace', goodplace],
  ])('gives every %s operation a flat JSON body with actor and context, and a JSON 2xx response', (_service, document) => {
    for (const [path, method, operation] of operationsOf(document)) {
      const schema = requestSchema(document, operation);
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
      expect([label, deref(document, content['application/json']!.schema).type]).toEqual([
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
    // 수정에서만 extraComponents에 null을 받는다(빠지거나 null이면 지금 값 유지). 나머지는 같다.
    const { extraComponents: createExtra, ...createRest } = createFields;
    const { extraComponents: updateExtra, ...updateRest } = updateFields;

    expect(createRest).toEqual(updateRest);
    expect((createExtra as JsonObject).type).toBe('array');
    expect((updateExtra as JsonObject).type).toEqual(['array', 'null']);
    expect((updateExtra as JsonObject).items).toEqual((createExtra as JsonObject).items);

    const createRequired = (schemas.ReservationCreateInput!.required as string[]).filter(
      (name) => name !== 'inquiryId' && name !== 'expectedInquiryStatus',
    );
    const updateRequired = (schemas.ReservationUpdateInput!.required as string[]).filter(
      (name) => name !== 'expectedUpdatedAt',
    );
    expect(createRequired.sort()).toEqual(updateRequired.sort());
  });

  it.each([
    ['ListingCreateInput', 'ListingUpdateInput', [] as string[]],
    ['MeetingCreateInput', 'MeetingUpdateInput', ['customerId', 'content']],
    [
      'ContractCreateInput',
      'ContractUpdateInput',
      ['meetingId', 'listingId', 'expectedMeetingStatus'],
    ],
  ])('keeps the goodplace fields the same for %s and %s', (createName, updateName, createOnly) => {
    const schemas = (goodplace.components as { schemas: Record<string, JsonObject> }).schemas;
    const create = { ...(schemas[createName]!.properties as JsonObject) };
    const update = { ...(schemas[updateName]!.properties as JsonObject) };

    for (const name of createOnly) {
      delete create[name];
    }
    delete update.expectedUpdatedAt;

    expect(create).toEqual(update);
  });

  it('requires the optional listing keys on update only (ADR-0022 G-7)', () => {
    const schemas = (goodplace.components as { schemas: Record<string, JsonObject> }).schemas;
    const createRequired = schemas.ListingCreateInput!.required as string[];
    const updateRequired = schemas.ListingUpdateInput!.required as string[];

    expect(updateRequired.filter((name) => !createRequired.includes(name)).sort()).toEqual([
      'expectedUpdatedAt',
      'features',
      'hasParking',
      'restroomCount',
    ]);
  });

  it.each([
    ['choidolsang', choidolsang],
    ['goodplace', goodplace],
  ])('keeps the %s document well below 1MB', (_service, document) => {
    expect(Buffer.byteLength(JSON.stringify(document))).toBeLessThan(1024 * 1024);
  });
});
