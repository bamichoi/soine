// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
// 초이돌상 예약 지출 웹훅(C13~C15) 실제 DB 통합 시험 (ADR-0029 결정 7-2).
// 실제 PostgreSQL에서 잠금·한 트랜잭션·멱등 저장·롤백·감사 로그가 이어지는지 본다(가짜 Prisma 시험으로는 확인되지 않는다).
//
// DANDELION_INTEGRATION_DATABASE_URL이 있을 때만 돈다(없으면 건너뛴다). 마이그레이션을 적용한 버리는 DB를 가리켜야 한다.
// 시험이 만든 예약·문의·컨셉은 끝나면 지운다(지출은 CASCADE). 멱등·감사 로그 행은 남는다(무작위 멱등 키).
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ChoidolsangReservationsService } from '../../../choidolsang/reservations/reservations.service';
import type { Transaction } from '../../../common/transaction';
import { AppValidationPipe } from '../../../common/validation-pipe';
import { PrismaModule } from '../../../prisma/prisma.module';
import { PrismaService } from '../../../prisma/prisma.service';
import { DandelionModule } from '../dandelion.module';
import { loadDandelionKeyConfig } from '../dandelion-keys';
import { DandelionRateLimiter } from '../dandelion-rate-limiter';
import { formatSignatureHeader, sha256Hex } from '../dandelion-signature';
import { DANDELION_KEY_CONFIG, DANDELION_RATE_LIMITER } from '../dandelion-signature.guard';
import { DandelionChoidolsangActions } from './dandelion-choidolsang.actions';

const DATABASE_URL = process.env.DANDELION_INTEGRATION_DATABASE_URL;
const describeWithDatabase = DATABASE_URL ? describe : describe.skip;

// 가짜 비밀(hex 64자). 이 시험 안에서만 쓴다.
const CHOIDOLSANG_SECRET = '8'.repeat(64);
const V1 = '/integrations/dandelion/v1';

function newKey(): string {
  return `it-${randomUUID()}`;
}

function headers(method: string, path: string, body: string, idempotencyKey: string) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const result: Record<string, string> = {
    'Idempotency-Key': idempotencyKey,
    'X-Dandelion-Key-Id': 'dnd-choidolsang-01',
    'X-Dandelion-Signature': formatSignatureHeader(CHOIDOLSANG_SECRET, {
      bodySha256: sha256Hex(body),
      idempotencyKey,
      method,
      pathWithQuery: path,
      timestamp,
    }),
    'X-Dandelion-Timestamp': timestamp,
  };

  if (body) {
    result['Content-Type'] = 'application/json';
  }

  return result;
}

const riceCake = (amount: number) => ({ amount, category: 'rice_cake' as const });

describeWithDatabase('dandelion choidolsang expenses with a real database (ADR-0029)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reservations: ChoidolsangReservationsService;
  let write: jest.SpyInstance;
  let previousDatabaseUrl: string | undefined;
  let conceptId: string;
  const tag = randomUUID().slice(0, 8);

  function send(
    method: 'post' | 'put' | 'delete',
    path: string,
    payload: Record<string, unknown>,
    idempotencyKey = newKey(),
  ) {
    const full = `${V1}${path}`;
    const body = JSON.stringify(payload);

    return request(app.getHttpServer())
      [method](full)
      .set(headers(method.toUpperCase(), full, body, idempotencyKey))
      .send(body);
  }

  /** 바로 예약으로 예약중 예약을 만든다(행사는 먼 미래라 다른 행과 섞이지 않는다). */
  function reservationFields(overrides: Record<string, unknown> = {}) {
    return {
      assignees: ['choi_gilwoo' as const],
      babyGender: 'girl' as const,
      babyName: '지출연동',
      conceptId,
      confirmedOn: '2033-01-10',
      customerName: `지출연동 ${tag}`,
      customerPhone: '01000000000',
      eventAt: '2033-02-05T11:00:00+09:00',
      eventLocation: '서울 지출연동',
      guestCount: 10,
      hasSnap: false,
      totalAmount: 300000,
      ...overrides,
    };
  }

  function createReservation(overrides: Record<string, unknown> = {}) {
    return reservations.createDirect(reservationFields(overrides));
  }

  /** 열어 둔 트랜잭션 안에서 run을 끝낸 뒤 release()가 불릴 때까지 커밋하지 않는다(잠금을 쥔 채 기다림). */
  function holdTransaction(run: (tx: Transaction) => Promise<unknown>) {
    let release!: () => void;
    let ready!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const done = prisma.$transaction(
      async (tx) => {
        await run(tx);
        ready();
        await gate;
      },
      { timeout: 15_000 },
    );

    return { done, held, release };
  }

  /** 프로미스가 끝났는지 지켜본다(거절도 끝난 것으로 본다). */
  function watch<T>(promise: Promise<T>) {
    const state = { settled: false };
    promise.then(
      () => {
        state.settled = true;
      },
      () => {
        state.settled = true;
      },
    );
    return state;
  }

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const expensesOf = (reservationId: string) =>
    `/choidolsang/reservations/${reservationId}/expenses`;

  beforeAll(async () => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, DandelionModule],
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
      .useValue(loadDandelionKeyConfig({ DANDELION_HMAC_DND_CHOIDOLSANG_01: CHOIDOLSANG_SECRET }))
      .overrideProvider(DANDELION_RATE_LIMITER)
      .useValue(new DandelionRateLimiter(Date.now, 6000, 1000))
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
    prisma = app.get(PrismaService);
    reservations = new ChoidolsangReservationsService(prisma);

    const concept = await prisma.choidolsangConcept.create({
      data: { name: `지출연동 컨셉 ${tag}`, price: 300000 },
    });
    conceptId = concept.id;
  });

  afterAll(async () => {
    if (prisma) {
      const made = await prisma.choidolsangReservation.findMany({
        select: { inquiryId: true },
        where: { customerName: { contains: tag } },
      });
      const ids = made.map((reservation) => reservation.inquiryId);
      // 지출 줄은 예약을 지우면 함께 지워진다(CASCADE).
      await prisma.choidolsangReservation.deleteMany({ where: { inquiryId: { in: ids } } });
      await prisma.choidolsangInquiryRecord.deleteMany({ where: { inquiryId: { in: ids } } });
      await prisma.choidolsangInquiry.deleteMany({ where: { id: { in: ids } } });
      await prisma.choidolsangConcept.deleteMany({ where: { id: conceptId } });
    }

    await app?.close();
    process.env.DATABASE_URL = previousDatabaseUrl;
    write.mockRestore();
  });

  it('adds, edits and deletes a line on a reserved reservation, moving the total and auditing', async () => {
    const created = await createReservation();

    // C13: 예약중 → 최종 결제 금액이 함께 는다
    const added = await send('post', expensesOf(created.id), {
      ...riceCake(30000),
      expectedStatus: 'reserved',
    }).expect(201);
    const expenseId = added.body.data.expenseId as string;
    expect(added.body.data).toMatchObject({
      amount: 30000,
      expenseAmount: 30000,
      incomeAmount: 300000,
      reservationId: created.id,
      reservationStatus: 'reserved',
      totalAmount: 330000,
    });
    expect(new Date(added.body.data.reservationUpdatedAt).getTime()).toBeGreaterThan(
      new Date(created.updatedAt).getTime(),
    );

    // C14: 낡은 expectedUpdatedAt은 409, 아무것도 안 바뀜
    const stale = await send('put', `${expensesOf(created.id)}/${expenseId}`, {
      ...riceCake(50000),
      expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
    }).expect(409);
    expect(stale.body.error).toMatchObject({
      code: 'STATE_CHANGED',
      details: { currentUpdatedAt: added.body.data.expenseUpdatedAt },
    });

    // C14: 차이(+20,000)만큼 조정
    const updated = await send('put', `${expensesOf(created.id)}/${expenseId}`, {
      ...riceCake(50000),
      expectedUpdatedAt: added.body.data.expenseUpdatedAt,
    }).expect(200);
    expect(updated.body.data).toMatchObject({
      amount: 50000,
      expenseAmount: 50000,
      expenseId,
      totalAmount: 350000,
    });

    // C15: 물리 삭제, 금액만큼 줄어듦
    const deleted = await send('delete', `${expensesOf(created.id)}/${expenseId}`, {
      expectedUpdatedAt: updated.body.data.expenseUpdatedAt,
    }).expect(200);
    expect(deleted.body.data).toMatchObject({
      deleted: true,
      expenseAmount: 0,
      expenseId,
      incomeAmount: 300000,
      totalAmount: 300000,
    });
    await expect(
      prisma.choidolsangReservationExpense.findUnique({ where: { id: expenseId } }),
    ).resolves.toBeNull();
    await expect(reservations.findByCode(created.code)).resolves.toMatchObject({
      expenses: [],
      totalAmount: 300000,
      updatedAt: deleted.body.data.reservationUpdatedAt,
    });

    const audits = await prisma.dandelionAuditLog.findMany({
      orderBy: { createdAt: 'asc' },
      select: { action: true, outcome: true, statusCode: true, targetType: true },
      where: { targetId: created.id },
    });
    expect(audits).toEqual([
      {
        action: 'reservation.expense.add',
        outcome: 'succeeded',
        statusCode: 201,
        targetType: 'reservation',
      },
      expect.objectContaining({ action: 'reservation.expense.update', statusCode: 409 }),
      expect.objectContaining({ action: 'reservation.expense.update', statusCode: 200 }),
      expect.objectContaining({ action: 'reservation.expense.delete', statusCode: 200 }),
    ]);
  });

  it('replays the first C13 result for the same key and adds only one line', async () => {
    const created = await createReservation();
    const key = newKey();
    const payload = { ...riceCake(10000), expectedStatus: 'reserved' };

    const first = await send('post', expensesOf(created.id), payload, key).expect(201);
    const second = await send('post', expensesOf(created.id), payload, key).expect(201);

    expect(second.body).toEqual(first.body);
    expect(second.headers['idempotent-replayed']).toBe('true');
    await expect(
      prisma.choidolsangReservationExpense.count({ where: { reservationId: created.id } }),
    ).resolves.toBe(1);
  });

  it('keeps the total of a completed reservation and refuses expenses over it', async () => {
    const created = await createReservation();
    await reservations.complete(created.code);

    const added = await send('post', expensesOf(created.id), {
      ...riceCake(30000),
      expectedStatus: 'completed',
    }).expect(201);
    expect(added.body.data).toMatchObject({
      incomeAmount: 270000,
      reservationStatus: 'completed',
      totalAmount: 300000,
    });

    const over = await send('post', expensesOf(created.id), {
      ...riceCake(270001),
      expectedStatus: 'completed',
    }).expect(422);
    expect(over.body.error).toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      details: { rule: 'expenses_exceed_total' },
    });
    await expect(
      prisma.choidolsangReservationExpense.count({ where: { reservationId: created.id } }),
    ).resolves.toBe(1);
  });

  it('refuses a cancelled reservation with 422, or 409 when expectedStatus differs', async () => {
    const created = await createReservation();
    await reservations.cancel(created.code, { refundAmount: 0 });

    const invalid = await send('post', expensesOf(created.id), {
      ...riceCake(1000),
      expectedStatus: 'cancelled',
    }).expect(422);
    const changed = await send('post', expensesOf(created.id), {
      ...riceCake(1000),
      expectedStatus: 'reserved',
    }).expect(409);

    expect(invalid.body.error).toMatchObject({
      code: 'INVALID_TRANSITION',
      details: { currentStatus: 'cancelled' },
    });
    expect(changed.body.error.details).toEqual({ currentStatus: 'cancelled' });
  });

  it('answers 404 expense for a line of another reservation', async () => {
    const owner = await createReservation({ expenses: [riceCake(10000)], totalAmount: 310000 });
    const other = await createReservation();
    const line = await prisma.choidolsangReservationExpense.findFirstOrThrow({
      where: { reservationId: owner.id },
    });

    const response = await send('put', `${expensesOf(other.id)}/${line.id}`, {
      ...riceCake(20000),
      expectedUpdatedAt: line.updatedAt.toISOString(),
    }).expect(404);

    expect(response.body.error.details).toEqual({ resource: 'expense' });
    await expect(
      prisma.choidolsangReservationExpense.findUniqueOrThrow({ where: { id: line.id } }),
    ).resolves.toMatchObject({ amount: 10000 });
  });

  // 백오피스 예약 수정과 C13이 겹칠 때(문의 → 예약 행 잠금). 잠금이 없으면 수정이 낡은 지출 합계로 검사해
  // 지출 합계 > 최종 결제 금액인 예약이 남는다.
  it('makes a backoffice edit wait for a C13 in flight and check against its expense', async () => {
    const created = await createReservation({ depositAmount: 0 });
    const actions = app.get(DandelionChoidolsangActions);
    const c13 = holdTransaction((tx) =>
      actions.addReservationExpense(tx, created.id, {
        ...riceCake(30000),
        expectedStatus: 'reserved',
      }),
    );
    await c13.held;

    const edit = reservations.update(
      created.code,
      reservationFields({ depositAmount: 0, totalAmount: 20000 }),
    );
    const editState = watch(edit);
    await pause(300);

    // C13이 커밋하기 전에는 수정이 잠금에서 기다린다.
    expect(editState.settled).toBe(false);

    c13.release();
    await c13.done;
    await expect(edit).rejects.toThrow('expenses must not exceed totalAmount');
    await expect(reservations.findByCode(created.code)).resolves.toMatchObject({
      expenseAmount: 30000,
      totalAmount: 330000,
    });
  });

  it('makes a C13 wait for a backoffice edit in flight and adjust the edited total', async () => {
    const created = await createReservation({ depositAmount: 0 });
    const edit = holdTransaction((tx) =>
      reservations.update(
        created.code,
        reservationFields({ depositAmount: 0, totalAmount: 100000 }),
        tx,
      ),
    );
    await edit.held;

    // supertest 요청은 then을 부를 때마다 다시 보내므로 한 번만 감싼다.
    const c13 = Promise.resolve(
      send('post', expensesOf(created.id), { ...riceCake(30000), expectedStatus: 'reserved' }),
    );
    const c13State = watch(c13);
    await pause(300);

    expect(c13State.settled).toBe(false);

    edit.release();
    await edit.done;
    const response = await c13;

    expect(response.status).toBe(201);
    // 수정이 정한 100,000원에 지출만큼 더해진다(수정 전 300,000원 기준이 아니다).
    expect(response.body.data).toMatchObject({ expenseAmount: 30000, totalAmount: 130000 });
  });

  it('refuses the 21st line', async () => {
    const created = await createReservation({
      expenses: Array.from({ length: 20 }, () => riceCake(0)),
    });

    const response = await send('post', expensesOf(created.id), {
      ...riceCake(0),
      expectedStatus: 'reserved',
    }).expect(422);

    expect(response.body.error.details).toEqual({ rule: 'expense_limit_reached' });
  });

  it('refuses a C15 that puts the reserved total under the deposit and rolls back', async () => {
    const created = await createReservation({
      depositAmount: 50000,
      expenses: [riceCake(30000)],
      totalAmount: 60000,
    });
    const line = await prisma.choidolsangReservationExpense.findFirstOrThrow({
      where: { reservationId: created.id },
    });

    const response = await send('delete', `${expensesOf(created.id)}/${line.id}`, {
      expectedUpdatedAt: line.updatedAt.toISOString(),
    }).expect(422);

    expect(response.body.error.details).toEqual({ rule: 'deposit_exceeds_total' });
    await expect(reservations.findByCode(created.code)).resolves.toMatchObject({
      expenseAmount: 30000,
      totalAmount: 60000,
      updatedAt: created.updatedAt,
    });
  });

  // ADR-0030: 문의를 숨김 삭제해도 이어진 예약의 지출 웹훅은 된다(예전에는 404 reservation).
  it('changes expenses of a reservation whose inquiry was hidden', async () => {
    const created = await createReservation();
    await prisma.choidolsangInquiry.update({
      data: { deletedAt: new Date() },
      where: { code: created.inquiryCode },
    });

    const added = await send('post', expensesOf(created.id), {
      ...riceCake(30000),
      expectedStatus: 'reserved',
    }).expect(201);

    expect(added.body.data).toMatchObject({ expenseAmount: 30000, totalAmount: 330000 });
  });
});
