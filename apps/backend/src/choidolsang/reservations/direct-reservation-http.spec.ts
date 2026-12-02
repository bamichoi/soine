// 바로 예약 API(POST /admin/choidolsang/reservations/direct)의 권한·입력 검증을 HTTP로 확인한다(ADR-0028).
// 예약 서비스는 가짜로 바꾸고, 관리자 권한 확인(AdminAuthService)은 가짜 Prisma로 실제 코드를 탄다.
import { Global, type INestApplication, Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Request as ExpressRequest, Response as ExpressResponse, NextFunction } from 'express';
import request from 'supertest';
import { AppValidationPipe } from '../../common/validation-pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { ChoidolsangReservationsModule } from './reservations.module';
import { ChoidolsangReservationsService } from './reservations.service';

const ADMIN_C = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ADMIN_G = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADMINS: Record<string, string[]> = { [ADMIN_C]: ['choidolsang'], [ADMIN_G]: ['goodplace'] };

type FindArgs = { where: { id: string }; select: { services?: { where?: { service: string } } } };

const prisma = {
  admin: {
    findUnique: jest.fn(({ where, select }: FindArgs) => {
      const services = ADMINS[where.id];

      if (!services) {
        return Promise.resolve(null);
      }

      const wanted = select.services?.where?.service;
      return Promise.resolve({
        services: services
          .filter((service) => !wanted || service === wanted)
          .map((service) => ({ service })),
      });
    }),
  },
};

@Global()
@Module({ exports: [PrismaService], providers: [{ provide: PrismaService, useValue: prisma }] })
class FakePrismaModule {}

const BODY = {
  assignees: ['choi_gilwoo'],
  babyGender: 'girl',
  babyName: '서윤',
  conceptId: '11111111-1111-4111-8111-111111111111',
  confirmedOn: '2026-12-02',
  customerName: '김고객',
  customerPhone: '010-1234-5678',
  eventAt: '2026-12-05T11:00:00+09:00',
  eventLocation: '서울 강남구',
  guestCount: 10,
  hasSnap: false,
  totalAmount: 300000,
};

describe('direct reservation HTTP (ADR-0028)', () => {
  let app: INestApplication;
  const createDirect = jest.fn((_input: unknown) => Promise.resolve({ code: '7K3FQ9AM' }));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [FakePrismaModule, ChoidolsangReservationsModule],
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
      .overrideProvider(ChoidolsangReservationsService)
      .useValue({ createDirect })
      .compile();

    app = moduleRef.createNestApplication();
    app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
      const adminId = req.headers['x-test-admin'];
      (req as unknown as { session: { adminId?: string } }).session =
        typeof adminId === 'string' ? { adminId } : {};
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    createDirect.mockClear();
  });

  const post = (body: Record<string, unknown>, adminId?: string) => {
    const call = request(app.getHttpServer()).post('/admin/choidolsang/reservations/direct');
    return (adminId ? call.set('x-test-admin', adminId) : call).send(body);
  };

  it('returns 401 without a login', async () => {
    await post(BODY).expect(401);
    expect(createDirect).not.toHaveBeenCalled();
  });

  it('returns 403 for an admin with goodplace access only', async () => {
    await post(BODY, ADMIN_G).expect(403);
    expect(createDirect).not.toHaveBeenCalled();
  });

  it('creates a reservation for a choidolsang admin, with empty optional fields as null', async () => {
    await post({ ...BODY, inquiryContent: '  ', kakaoNickname: '' }, ADMIN_C).expect(201);

    expect(createDirect).toHaveBeenCalledWith(
      expect.objectContaining({
        customerPhone: '01012345678',
        inquiryContent: null,
        kakaoNickname: null,
      }),
    );
  });

  it('refuses a nickname longer than 50 characters', async () => {
    await post({ ...BODY, kakaoNickname: '가'.repeat(51) }, ADMIN_C).expect(400);
    expect(createDirect).not.toHaveBeenCalled();
  });

  it('refuses an inquiry code (the direct path always makes a new inquiry)', async () => {
    await post({ ...BODY, inquiryCode: '7K3FQ9AM' }, ADMIN_C).expect(400);
  });
});
