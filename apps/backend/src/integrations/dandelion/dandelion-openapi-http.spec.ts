// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
// GET /openapi.json HTTP 시험(가짜 Prisma). 서명 가드가 GET·빈 본문을 받는지, 키 서비스로 거르는지 본다.
import { Global, type INestApplication, Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppValidationPipe } from '../../common/validation-pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { DandelionModule } from './dandelion.module';
import { EMPTY_BODY_SHA256 } from './dandelion-constants';
import { loadDandelionKeyConfig } from './dandelion-keys';
import { formatSignatureHeader } from './dandelion-signature';
import { DANDELION_KEY_CONFIG } from './dandelion-signature.guard';

const CHOIDOLSANG_SECRET = '7'.repeat(64);
const GOODPLACE_SECRET = '8'.repeat(64);
const PATH = '/integrations/dandelion/v1/openapi.json';

const prisma = {
  $executeRaw: jest.fn(() => Promise.resolve(0)),
  adminServiceAccess: { findUnique: jest.fn(() => Promise.resolve(null)) },
  dandelionAuditLog: { create: jest.fn(() => Promise.resolve({})) },
};

@Global()
@Module({ exports: [PrismaService], providers: [{ provide: PrismaService, useValue: prisma }] })
class FakePrismaModule {}

let sequence = 0;

/** 단델리온과 같이 GET도 본문 없이 서명하고, 요청마다 새 Idempotency-Key를 붙인다. */
function signedGet({
  keyId = 'dnd-choidolsang-01',
  secret = CHOIDOLSANG_SECRET,
  timestamp = String(Math.floor(Date.now() / 1000)),
} = {}) {
  sequence += 1;
  const idempotencyKey = `openapi-get-${String(sequence).padStart(4, '0')}`;

  return {
    'Idempotency-Key': idempotencyKey,
    'X-Dandelion-Key-Id': keyId,
    'X-Dandelion-Signature': formatSignatureHeader(secret, {
      bodySha256: EMPTY_BODY_SHA256,
      idempotencyKey,
      method: 'GET',
      pathWithQuery: PATH,
      timestamp,
    }),
    'X-Dandelion-Timestamp': timestamp,
  };
}

type Operation = { operationId: string };
type Document = { openapi: string; paths: Record<string, Record<string, Operation>> };

function operationIds(document: Document): string[] {
  return Object.values(document.paths)
    .flatMap((item) => Object.values(item))
    .map((operation) => operation.operationId)
    .sort();
}

describe('GET /integrations/dandelion/v1/openapi.json', () => {
  let app: INestApplication;
  let write: jest.SpyInstance;

  beforeAll(async () => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const moduleRef = await Test.createTestingModule({
      imports: [FakePrismaModule, DandelionModule],
      providers: [
        {
          provide: APP_PIPE,
          useValue: new AppValidationPipe({
            forbidNonWhitelisted: true,
            transform: true,
            whitelist: true,
          }),
        },
      ],
    })
      .overrideProvider(DANDELION_KEY_CONFIG)
      .useValue(
        loadDandelionKeyConfig({
          DANDELION_HMAC_DND_CHOIDOLSANG_01: CHOIDOLSANG_SECRET,
          DANDELION_HMAC_DND_GOODPLACE_01: GOODPLACE_SECRET,
        }),
      )
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    write.mockRestore();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the choidolsang document as JSON with no-store for a choidolsang key', async () => {
    const response = await request(app.getHttpServer()).get(PATH).set(signedGet()).expect(200);
    const document = response.body as Document;

    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers.location).toBeUndefined();
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(Buffer.byteLength(response.text)).toBeLessThan(1024 * 1024);
    expect(document.openapi).toBe('3.1.0');
    expect(operationIds(document)).toEqual(
      [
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
      ].sort(),
    );
    expect(response.text).not.toMatch(/"\$ref":\s*"(?!#\/components\/)/);
    expect(prisma.dandelionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'openapi.get',
        keyId: 'dnd-choidolsang-01',
        method: 'GET',
        outcome: 'succeeded',
        statusCode: 200,
      }),
    });
  });

  it('returns only ping for a goodplace key', async () => {
    const response = await request(app.getHttpServer())
      .get(PATH)
      .set(signedGet({ keyId: 'dnd-goodplace-01', secret: GOODPLACE_SECRET }))
      .expect(200);
    const document = response.body as Document;

    expect(Object.keys(document.paths)).toEqual(['/ping']);
    expect(operationIds(document)).toEqual(['ping']);
  });

  it('answers 401 missing_headers without a signature', async () => {
    const response = await request(app.getHttpServer()).get(PATH).expect(401);

    expect(response.body.error.details).toEqual({ reason: 'missing_headers' });
    expect(prisma.dandelionAuditLog.create).not.toHaveBeenCalled();
  });

  it('answers 401 invalid_signature for a wrong secret', async () => {
    const response = await request(app.getHttpServer())
      .get(PATH)
      .set(signedGet({ secret: '9'.repeat(64) }))
      .expect(401);

    expect(response.body.error.details).toEqual({ reason: 'invalid_signature' });
  });

  it('answers 401 timestamp_out_of_range for an old signature', async () => {
    const response = await request(app.getHttpServer())
      .get(PATH)
      .set(signedGet({ timestamp: String(Math.floor(Date.now() / 1000) - 301) }))
      .expect(401);

    expect(response.body.error.details).toEqual({ reason: 'timestamp_out_of_range' });
  });

  it('answers 400 for a query string (signed paths carry no query)', async () => {
    const response = await request(app.getHttpServer())
      .get(`${PATH}?v=1`)
      .set(signedGet())
      .expect(400);

    expect(response.body.error.details).toEqual({ reason: 'query_not_allowed' });
  });
});
