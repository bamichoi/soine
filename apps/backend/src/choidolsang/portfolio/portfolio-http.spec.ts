// 포트폴리오 API의 권한·업로드 검사·공개 경로를 HTTP로 확인한다 (ADR-0031 결정 6·7·10).
// 사람이 확정해야 함: 로그인 없는 공개 API의 경로 검사와 노출 범위, 업로드 검사.
// 서비스는 실제 코드를 쓰고, DB는 가짜 Prisma, 저장소는 임시 폴더(local 드라이버)다.
// 실제 DB로 올리기→변환→순서→삭제를 도는 시험은 portfolio.integration.spec.ts에 있다.
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Global, type INestApplication, Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Request as ExpressRequest, Response as ExpressResponse, NextFunction } from 'express';
import request from 'supertest';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { AppValidationPipe } from '../../common/validation-pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { readMediaConfig } from './media-config';
import { originalKey, publicKey } from './media-keys';
import { LocalMediaStorage } from './media-storage';
import { ChoidolsangPortfolioController } from './portfolio.controller';
import {
  ChoidolsangPortfolioService,
  MEDIA_CONFIG,
  MEDIA_STORAGE,
  PORTFOLIO_CATALOG,
} from './portfolio.service';
import { DEFAULT_PORTFOLIO_CATALOG } from './portfolio-catalog';
import { heicHeader, phoneJpeg, solid } from './portfolio-image.helper-spec';
import { ChoidolsangPortfolioPublicController } from './portfolio-public.controller';

const ADMIN_C = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ADMIN_G = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADMINS: Record<string, string[]> = { [ADMIN_C]: ['choidolsang'], [ADMIN_G]: ['goodplace'] };

const IMAGE_ID = '3f2b8c1e-6d4a-4b7e-9a1c-2d3e4f5a6b7c';
const PHOTO_ID = '5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const PREFIX = 'choidolsang/portfolio/';
const VARIANT_KEY = publicKey(PREFIX, IMAGE_ID, '480.webp');
const OG_KEY = publicKey(PREFIX, IMAGE_ID, 'og-50-50.jpg');
const ORIGINAL_KEY = originalKey(PREFIX, IMAGE_ID, 'jpg');

type FindArgs = { where: { id: string }; select: { services?: { where?: { service: string } } } };

const image = {
  createdAt: new Date('2026-12-17T00:00:00.000Z'),
  createdById: ADMIN_C,
  createdByName: '김초이',
  height: 600,
  id: IMAGE_ID,
  ogKey: OG_KEY,
  originalBytes: 1234,
  originalKey: ORIGINAL_KEY,
  originalMime: 'image/jpeg',
  variants: [{ bytes: 5, h: 600, key: VARIANT_KEY, w: 480 }],
  width: 480,
};

const homePhoto = {
  alt: '돌상 정면',
  createdAt: new Date('2026-12-17T00:00:00.000Z'),
  createdById: ADMIN_C,
  createdByName: '김초이',
  focalX: 50,
  focalY: 50,
  id: PHOTO_ID,
  image,
  imageId: IMAGE_ID,
  mobileImage: null,
  mobileImageId: null,
  position: 1,
  slotKey: 'home-feature',
  updatedAt: new Date('2026-12-17T00:00:00.000Z'),
  updatedById: null,
  updatedByName: null,
};

const prisma = {
  $transaction: jest.fn(() => Promise.reject(new Error('no transactions in this test'))),
  admin: {
    findUnique: jest.fn(({ where, select }: FindArgs) => {
      const services = ADMINS[where.id];

      if (!services) {
        return Promise.resolve(null);
      }

      const wanted = select.services?.where?.service;
      return Promise.resolve({
        id: where.id,
        name: '김초이',
        services: services
          .filter((service) => !wanted || service === wanted)
          .map((service) => ({ service })),
      });
    }),
  },
  choidolsangPortfolioImage: {
    findUnique: jest.fn(({ where }: { where: { id: string } }) =>
      Promise.resolve(where.id === IMAGE_ID ? image : null),
    ),
  },
  choidolsangPortfolioPhoto: {
    count: jest.fn(() => Promise.resolve(0)),
    findMany: jest.fn(() => Promise.resolve([homePhoto])),
    findUnique: jest.fn(() => Promise.resolve(homePhoto)),
  },
};

@Global()
@Module({ exports: [PrismaService], providers: [{ provide: PrismaService, useValue: prisma }] })
class FakePrismaModule {}

async function createApp(storage: LocalMediaStorage | null): Promise<INestApplication> {
  // 모듈의 컨트롤러·서비스를 그대로 쓰고, 설정·저장소·카탈로그만 시험 값으로 넣는다.
  const moduleRef = await Test.createTestingModule({
    controllers: [ChoidolsangPortfolioController, ChoidolsangPortfolioPublicController],
    imports: [FakePrismaModule, AdminAuthModule],
    providers: [
      ChoidolsangPortfolioService,
      { provide: PORTFOLIO_CATALOG, useValue: DEFAULT_PORTFOLIO_CATALOG },
      {
        provide: MEDIA_CONFIG,
        useValue: {
          ...readMediaConfig({}),
          publicBaseUrl: 'https://api.example.com/choidolsang/public/media',
        },
      },
      { provide: MEDIA_STORAGE, useValue: storage },
      {
        provide: APP_PIPE,
        useValue: new AppValidationPipe({
          forbidNonWhitelisted: true,
          transform: true,
          whitelist: true,
        }),
      },
    ],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
    const adminId = req.headers['x-test-admin'];
    (req as unknown as { session: { adminId?: string } }).session =
      typeof adminId === 'string' ? { adminId } : {};
    next();
  });
  await app.init();
  return app;
}

describe('portfolio HTTP (ADR-0031)', () => {
  let app: INestApplication;
  let root: string;
  let storage: LocalMediaStorage;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'soine-portfolio-http-'));
    storage = new LocalMediaStorage(root);
    await storage.put(VARIANT_KEY, Buffer.from('webp!'));
    await storage.put(OG_KEY, Buffer.from('jpeg!'));
    await storage.put(ORIGINAL_KEY, Buffer.from('secret original with gps'));
    app = await createApp(storage);
  });

  afterAll(async () => {
    await app.close();
    await rm(root, { force: true, recursive: true });
  });

  beforeEach(() => {
    prisma.choidolsangPortfolioPhoto.count.mockClear();
    prisma.choidolsangPortfolioPhoto.count.mockImplementation(() => Promise.resolve(0));
    prisma.$transaction.mockClear();
  });

  const server = () => app.getHttpServer();
  const asAdmin = (call: request.Test, adminId = ADMIN_C) => call.set('x-test-admin', adminId);

  async function storedFiles(): Promise<string[]> {
    return (await readdir(root, { recursive: true })).sort();
  }

  describe('admin guard', () => {
    it('needs a login', async () => {
      await request(server()).get('/admin/choidolsang/portfolio/slots').expect(401);
      await request(server())
        .post('/admin/choidolsang/portfolio/slots/home-feature/photos')
        .attach('file', await phoneJpeg(400, 300), 'a.jpg')
        .expect(401);
      await request(server()).delete(`/admin/choidolsang/portfolio/photos/${PHOTO_ID}`).expect(401);
    });

    it('refuses an admin without choidolsang access', async () => {
      await asAdmin(request(server()).get('/admin/choidolsang/portfolio/slots'), ADMIN_G).expect(
        403,
      );
    });

    it('lists the slots for a choidolsang admin', async () => {
      const response = await asAdmin(
        request(server()).get('/admin/choidolsang/portfolio/slots'),
      ).expect(200);

      expect(response.body.slots[0]).toMatchObject({
        count: 1,
        cover: {
          focalX: 50,
          url: `https://api.example.com/choidolsang/public/media/${IMAGE_ID}/480.webp`,
        },
        key: 'home-feature',
      });
      expect(JSON.stringify(response.body)).not.toContain('originals');
    });
  });

  describe('upload checks', () => {
    const upload = (key: string) =>
      asAdmin(request(server()).post(`/admin/choidolsang/portfolio/slots/${key}/photos`));

    it('needs a file', async () => {
      const response = await upload('about-hero').field('note', 'x').expect(400);
      expect(response.body.message).toBe('File is required');
    });

    it('refuses a file under another field name', async () => {
      await upload('about-hero')
        .attach('image', await phoneJpeg(400, 300), 'a.jpg')
        .expect(400);
    });

    it('refuses more than 30MB with 413 before converting', async () => {
      const big = Buffer.alloc(30 * 1024 * 1024 + 1, 0xff);
      await upload('about-hero').attach('file', big, 'big.jpg').expect(413);
      expect(await storedFiles()).toHaveLength(3 + 5);
    });

    it.each([
      ['HEIC', () => Promise.resolve(heicHeader()), 'photo.heic', 'Unsupported image format'],
      ['GIF named .jpg', () => solid(400, 300, 'gif'), 'photo.jpg', 'Unsupported image format'],
      ['tiny PNG', () => solid(200, 100, 'png'), 'tiny.png', 'Image is too small'],
    ])('rejects %s by its content', async (_name, make, filename, message) => {
      const before = await storedFiles();
      const response = await upload('about-hero')
        .attach('file', await make(), { contentType: 'image/jpeg', filename })
        .expect(400);

      expect(response.body.message).toBe(message);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(await storedFiles()).toEqual(before);
    });

    it('answers 404 for a slot that is not in the catalog', async () => {
      await upload('concept-unknown-cover')
        .attach('file', await phoneJpeg(400, 300), 'a.jpg')
        .expect(404);
    });

    it.each([
      'Home-Feature',
      '..%2F..%2Fetc',
      'home_feature',
      `${'a'.repeat(121)}`,
    ])('answers 404 for the badly shaped slot key %s', async (key) => {
      await asAdmin(request(server()).get(`/admin/choidolsang/portfolio/slots/${key}`)).expect(404);
    });

    it('refuses a full slot with 409 before converting', async () => {
      prisma.choidolsangPortfolioPhoto.count.mockImplementation(() => Promise.resolve(3));
      const response = await upload('home-feature')
        .attach('file', await phoneJpeg(400, 300), 'a.jpg')
        .expect(409);

      expect(response.body.message).toBe('Slot is full');
    });

    it('refuses a second photo in a single slot with 409', async () => {
      prisma.choidolsangPortfolioPhoto.count.mockImplementation(() => Promise.resolve(1));
      const response = await upload('site-og')
        .attach('file', await phoneJpeg(400, 300), 'a.jpg')
        .expect(409);

      expect(response.body.message).toBe('Slot already has a photo');
    });

    it('refuses a mobile image outside home-feature', async () => {
      prisma.choidolsangPortfolioPhoto.findUnique.mockImplementationOnce(() =>
        Promise.resolve({ ...homePhoto, slotKey: 'about-hero' }),
      );
      await asAdmin(
        request(server()).put(`/admin/choidolsang/portfolio/photos/${PHOTO_ID}/mobile-image`),
      )
        .attach('file', await phoneJpeg(400, 300), 'a.jpg')
        .expect(400);
    });

    it.each([
      [{ alt: 'x'.repeat(81) }],
      [{ focalX: 101 }],
      [{ focalY: -1 }],
      [{ focalX: 1.5 }],
      [{ extra: true }],
    ])('refuses the photo change %j', async (body) => {
      await asAdmin(request(server()).patch(`/admin/choidolsang/portfolio/photos/${PHOTO_ID}`))
        .send(body)
        .expect(400);
    });

    it('refuses a photo id that is not a uuid', async () => {
      await asAdmin(request(server()).delete('/admin/choidolsang/portfolio/photos/abc')).expect(
        400,
      );
    });

    it('refuses an order with ids that are not uuids', async () => {
      await asAdmin(request(server()).put('/admin/choidolsang/portfolio/slots/home-feature/order'))
        .send({ photoIds: ['x'] })
        .expect(400);
    });
  });

  describe('public API (no login)', () => {
    it('gives the portfolio without internal keys or admin names, cached for a minute', async () => {
      const response = await request(server()).get('/choidolsang/public/portfolio').expect(200);

      expect(response.headers['cache-control']).toBe('public, max-age=60');
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(response.body.concepts[0]).toEqual({
        components: expect.any(Array),
        id: 'baekja',
        name: '백자',
      });
      expect(response.body.archiveRecords).toHaveLength(5);
      expect(response.body.slots['home-feature']).toEqual([
        {
          alt: '돌상 정면',
          focalX: 50,
          focalY: 50,
          height: 600,
          id: PHOTO_ID,
          image: {
            src: `https://api.example.com/choidolsang/public/media/${IMAGE_ID}/480.webp`,
            srcSet: [
              {
                url: `https://api.example.com/choidolsang/public/media/${IMAGE_ID}/480.webp`,
                w: 480,
              },
            ],
          },
          mobile: null,
          og: `https://api.example.com/choidolsang/public/media/${IMAGE_ID}/og-50-50.jpg`,
          order: 1,
          width: 480,
        },
      ]);

      const text = JSON.stringify(response.body);
      for (const secret of ['originals', '김초이', 'createdBy', 'originalKey', ADMIN_C]) {
        expect(text).not.toContain(secret);
      }
    });

    it('serves a variant with immutable cache headers', async () => {
      const response = await request(server())
        .get(`/choidolsang/public/media/${IMAGE_ID}/480.webp`)
        .expect(200);

      expect(response.headers).toMatchObject({
        'cache-control': 'public, max-age=31536000, immutable',
        'content-length': '5',
        'content-type': 'image/webp',
        etag: `"${IMAGE_ID}-480.webp"`,
        'x-content-type-options': 'nosniff',
      });
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(Buffer.from(response.body).toString()).toBe('webp!');
    });

    it('serves the share JPEG of the current focal point', async () => {
      const response = await request(server())
        .get(`/choidolsang/public/media/${IMAGE_ID}/og-50-50.jpg`)
        .expect(200);
      expect(response.headers['content-type']).toBe('image/jpeg');
    });

    it('answers 304 for a matching ETag', async () => {
      await request(server())
        .get(`/choidolsang/public/media/${IMAGE_ID}/480.webp`)
        .set('If-None-Match', `"${IMAGE_ID}-480.webp"`)
        .expect(304);
    });

    it.each([
      `${IMAGE_ID}/original.jpg`,
      `${IMAGE_ID}/og.jpg`,
      `${IMAGE_ID}/480.WEBP`,
      `${IMAGE_ID}/..%2F..%2Foriginals%2F${IMAGE_ID}.jpg`,
      `${IMAGE_ID}/%2e%2e`,
      `${IMAGE_ID}/480.webp%00`,
    ])('refuses the file name in %s with 400', async (path) => {
      const response = await request(server()).get(`/choidolsang/public/media/${path}`);

      expect(response.status).toBe(400);
      expect(response.headers['cache-control'] ?? '').not.toContain('immutable');
      expect(JSON.stringify(response.body)).not.toContain('secret');
    });

    it.each([
      'not-a-uuid/480.webp',
      '..%2Foriginals/480.webp',
      // uuid v1은 받지 않는다 (서버는 v4만 만든다)
      '3f2b8c1e-6d4a-1b7e-9a1c-2d3e4f5a6b7c/480.webp',
    ])('refuses the image id in %s with 400', async (path) => {
      await request(server()).get(`/choidolsang/public/media/${path}`).expect(400);
    });

    it.each([
      // 이미지 행이 없다
      ['8c9d0e1f-2a3b-4c5d-8e6f-7a8b9c0d1e2f/480.webp'],
      // 그 이미지에 없는 단계
      [`${IMAGE_ID}/960.webp`],
      // 지금 초점의 공유 파일이 아니다
      [`${IMAGE_ID}/og-10-10.jpg`],
    ])('answers 404 for %s without long caching', async (path) => {
      const response = await request(server()).get(`/choidolsang/public/media/${path}`).expect(404);
      expect(response.headers['cache-control']).toBeUndefined();
    });

    it('cannot reach the private original through any path', async () => {
      for (const path of [
        `${IMAGE_ID}.jpg`,
        `originals/${IMAGE_ID}.jpg`,
        `${IMAGE_ID}/..%2F..%2Foriginals%2F${IMAGE_ID}.jpg`,
        `..%2Foriginals%2F${IMAGE_ID}.jpg/480.webp`,
      ]) {
        const response = await request(server()).get(`/choidolsang/public/media/${path}`);
        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(`${response.text ?? ''}${JSON.stringify(response.body ?? null)}`).not.toContain(
          'secret original',
        );
      }
    });
  });
});

describe('portfolio HTTP with storage off (ADR-0031 결정 11)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp(null);
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 503 for media and gives the text without photos', async () => {
    await request(app.getHttpServer())
      .get(`/choidolsang/public/media/${IMAGE_ID}/480.webp`)
      .expect(503);

    const response = await request(app.getHttpServer())
      .get('/choidolsang/public/portfolio')
      .expect(200);
    expect(response.body.slots).toEqual({});
    expect(response.body.concepts).toHaveLength(4);
  });

  it('answers 503 for uploads', async () => {
    await request(app.getHttpServer())
      .post('/admin/choidolsang/portfolio/slots/about-hero/photos')
      .set('x-test-admin', ADMIN_C)
      .attach('file', await phoneJpeg(400, 300), 'a.jpg')
      .expect(503);
  });
});
