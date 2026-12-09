// scripts/seed-demo.mjs 시험 (Issue #25). DB 대신 쿼리를 기록하는 가짜 client를 쓴다.
// 실행: pnpm --filter @soine/backend test (node --test)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BUSINESS_TABLES,
  buildDemoData,
  DEFAULT_SEED,
  defaultRefundAmount,
  deriveListingStatus,
  deriveMeetingStatus,
  formatManwon,
  SEED_DEMO_LOCK_KEY,
  seedDemo,
  tableKey,
  toSeoulDateKey,
} from './seed-demo.mjs';

// 한국 시각 2026-11-30 15:00
const NOW = new Date('2026-11-30T06:00:00.000Z');
const TODAY = toSeoulDateKey(NOW);

/** counts: 테이블 키 → 행 수. 없으면 0 */
function createFakeClient(counts = {}) {
  const queries = [];

  return {
    queries,
    query(text, values) {
      queries.push({ text, values });

      if (text.includes('count(*)')) {
        return Promise.resolve({
          rows: BUSINESS_TABLES.map((table) => ({
            count: counts[tableKey(table)] ?? 0,
            table: tableKey(table),
          })),
        });
      }

      return Promise.resolve({ rows: [], rowCount: 1 });
    },
  };
}

async function run(counts) {
  const client = createFakeClient(counts);
  const lines = [];
  const result = await seedDemo({ client, now: NOW, out: (line) => lines.push(line) });

  return { client, lines, result };
}

function inserts(client) {
  return client.queries.filter((query) => query.text.startsWith('INSERT'));
}

describe('seedDemo', () => {
  it('업무 테이블 하나에라도 행이 있으면 아무것도 넣지 않고 건너뛴다', async () => {
    const { client, lines, result } = await run({ 'goodplace.contracts': 3 });

    assert.equal(result, 'skipped');
    assert.deepEqual(inserts(client), []);
    assert.equal(client.queries.at(-1).text, 'ROLLBACK');
    assert.match(lines[0], /skipped/);
    assert.match(lines[0], /goodplace\.contracts=3/);
  });

  it('비어 있으면 잠금 안에서 모든 업무 테이블을 한 트랜잭션으로 넣는다', async () => {
    const { client, result } = await run();
    const texts = client.queries.map((query) => query.text);

    assert.equal(result, 'seeded');
    assert.equal(texts[0], 'BEGIN');
    assert.equal(texts[1], 'SELECT pg_advisory_xact_lock($1)');
    assert.deepEqual(client.queries[1].values, [SEED_DEMO_LOCK_KEY]);
    assert.match(texts[2], /count\(\*\)/);
    assert.equal(texts.at(-1), 'COMMIT');

    const targets = new Set(
      inserts(client).map((query) =>
        query.text
          .match(/^INSERT INTO "(\w+)"\."(\w+)"/)
          .slice(1, 3)
          .join('.'),
      ),
    );
    assert.deepEqual([...targets].sort(), BUSINESS_TABLES.map(tableKey).sort());
  });

  it('admin 스키마는 읽지도 쓰지도 않는다', async () => {
    const { client } = await run();

    for (const { text } of client.queries) {
      assert.ok(!/"admin"/.test(text), text.slice(0, 80));
      assert.ok(!/admin_|admins/.test(text), text.slice(0, 80));
    }
    for (const table of BUSINESS_TABLES) {
      assert.ok(['choidolsang', 'goodplace'].includes(table.schema));
    }
  });

  it('넣다가 실패하면 되돌리고 오류를 다시 던진다', async () => {
    const client = createFakeClient();
    const original = client.query;
    client.query = (text, values) => {
      if (text.includes('"goodplace"."meetings"') && text.startsWith('INSERT')) {
        return Promise.reject(new Error('insert failed'));
      }
      return original(text, values);
    };

    await assert.rejects(seedDemo({ client, now: NOW, out: () => undefined }), /insert failed/);
    assert.equal(client.queries.at(-1).text, 'ROLLBACK');
    assert.ok(!client.queries.some((query) => query.text === 'COMMIT'));
  });

  it('출력에 접속 정보가 없다', async () => {
    const { lines } = await run();

    assert.ok(lines.every((line) => !/postgres(ql)?:\/\/|password|sslrootcert/i.test(line)));
  });
});

/** 완료일은 계약완료와, 계약완료 뒤 취소한 계약에만 있다(ADR-0019). */
function assertCompletedAt(contract) {
  if (contract.status === 'completed') {
    assert.notEqual(contract.completedAt, null);
  } else if (contract.status === 'contracting') {
    assert.equal(contract.completedAt, null);
  } else if (contract.completedAt !== null) {
    assert.ok(contract.completedAt < contract.cancelledAt);
  }
}

describe('buildDemoData', () => {
  const data = buildDemoData({ now: NOW });
  const rows = (key) => data[key];

  it('같은 시각·시드면 같은 데이터를 만든다', () => {
    assert.equal(
      JSON.stringify(buildDemoData({ now: NOW, seed: DEFAULT_SEED })),
      JSON.stringify(data),
    );
  });

  it('화면이 차도록 넉넉히 만든다', () => {
    assert.ok(rows('choidolsang.concepts').length >= 10);
    assert.ok(rows('choidolsang.inquiries').length >= 150);
    assert.ok(rows('choidolsang.reservations').length >= 200);
    assert.ok(rows('goodplace.customers').length >= 150);
    assert.ok(rows('goodplace.listings').length >= 100);
    assert.ok(rows('goodplace.meetings').length >= 200);
    assert.ok(rows('goodplace.contracts').length >= 140);
    for (const table of BUSINESS_TABLES) {
      assert.ok(rows(tableKey(table)).length > 0, tableKey(table));
    }
  });

  it('모든 컬럼에 값이 있고, NULL은 앱 규칙상 비어야 하는 칸에만 있다', () => {
    const allowedNull = {
      'choidolsang.concepts': ['deletedAt'],
      // 일정에서 바로 남긴 고객은 닉네임이 비어 있을 수 있다(ADR-0028).
      'choidolsang.inquiries': [
        'kakaoNickname',
        'rejectionCategory',
        'rejectionReason',
        'deletedAt',
      ],
      'choidolsang.notifications': ['readAt', 'resolvedAt'],
      'choidolsang.reservations': ['cancelledAt', 'refundAmount', 'cancelRevenue', 'completedAt'],
      'goodplace.contracts': ['cancelReason', 'completedAt', 'cancelledAt'],
      // 일정만 먼저 잡은 미팅은 자세한 항목이 비어 있다(ADR-0026 9절).
      'goodplace.meeting_schedules': ['memo'],
      'goodplace.meetings': [
        'inflowSourceDetail',
        'stoppedAt',
        'interestArea',
        'desiredBusiness',
        'desiredPyeongMin',
        'desiredPyeongMax',
        'desiredFloor',
        'desiredRent',
        'maxDeposit',
        'maxPremium',
        'inflowSource',
      ],
      'goodplace.notifications': ['readAt', 'resolvedAt'],
    };
    for (const table of BUSINESS_TABLES) {
      const key = tableKey(table);
      for (const row of rows(key)) {
        for (const column of table.columns) {
          assert.notEqual(row[column], undefined, `${key}.${column}`);
          if (row[column] === null) {
            assert.ok(allowedNull[key]?.includes(column), `${key}.${column} is null`);
          }
        }
      }
    }
  });

  it('[샘플] 표시가 없고 전화번호는 허구 번호이며 겹치지 않는다', () => {
    assert.ok(!JSON.stringify(data).includes('[샘플]'));
    const phones = [
      ...rows('choidolsang.reservations').map((row) => row.customerPhone),
      ...rows('goodplace.customers').map((row) => row.phone),
    ];
    for (const phone of [
      ...phones,
      ...rows('goodplace.listings').map((row) => row.clientPhone),
      ...rows('goodplace.contracts').map((row) => row.landlordPhone),
    ]) {
      assert.match(phone, /^010000[0-3]\d{4}$/);
    }
    assert.equal(new Set(phones).size, phones.length);
  });

  it('번호는 서비스와 같은 8자리 규칙이고 겹치지 않는다', () => {
    for (const key of [
      'choidolsang.inquiries',
      'goodplace.customers',
      'goodplace.listings',
      'goodplace.meetings',
    ]) {
      const codes = rows(key).map((row) => row.code);
      assert.equal(new Set(codes).size, codes.length, key);
      for (const code of codes) {
        assert.match(code, /^[0-9A-HJKMNP-TV-Z]{8}$/);
      }
    }
  });

  it('예약은 문의 하나에 하나이고 번호·상태가 규칙과 맞다', () => {
    const inquiries = new Map(rows('choidolsang.inquiries').map((row) => [row.id, row]));
    const inquiryIds = new Set();
    for (const reservation of rows('choidolsang.reservations')) {
      const inquiry = inquiries.get(reservation.inquiryId);
      assert.ok(!inquiryIds.has(inquiry.id));
      inquiryIds.add(inquiry.id);
      assert.equal(reservation.code, inquiry.code);
      assert.equal(inquiry.status, reservation.status === 'cancelled' ? 'cancelled' : 'confirmed');
      assert.ok(reservation.depositAmount <= reservation.totalAmount);
      assert.ok(reservation.assignees.length >= 1);
      assert.ok(reservation.confirmedOn >= inquiry.inquiredOn);
    }
    for (const inquiry of inquiries.values()) {
      // 거절 사유 글은 선택이라 거절이어도 비어 있을 수 있다(ADR-0028).
      if (inquiry.status !== 'rejected') {
        assert.equal(inquiry.rejectionReason, null);
      }
      assert.equal(inquiry.rejectionCategory !== null, inquiry.status === 'rejected');
      assert.equal(inquiryIds.has(inquiry.id), ['confirmed', 'cancelled'].includes(inquiry.status));
    }
  });

  it('일부 예약에 떡값 지출이 있고, 최종 결제 금액에 들어 있다(ADR-0029)', () => {
    const reservations = new Map(rows('choidolsang.reservations').map((row) => [row.id, row]));
    const expenses = rows('choidolsang.reservation_expenses');
    const sums = new Map();
    assert.ok(expenses.length > 0);
    for (const expense of expenses) {
      assert.ok(reservations.has(expense.reservationId));
      assert.equal(expense.category, 'rice_cake');
      assert.ok(expense.amount > 0);
      sums.set(expense.reservationId, (sums.get(expense.reservationId) ?? 0) + expense.amount);
    }
    assert.ok(sums.size < reservations.size);
    for (const [reservationId, sum] of sums) {
      const reservation = reservations.get(reservationId);
      // 수입(최종 결제 금액 − 지출)이 예약금보다 작지 않게 남는다.
      assert.ok(reservation.totalAmount - sum >= reservation.depositAmount);
    }
  });

  it('취소환불은 환불 규칙값, 완료는 행사 뒤 시각이다', () => {
    for (const reservation of rows('choidolsang.reservations')) {
      const cancelled = reservation.status === 'cancelled';
      assert.equal(reservation.cancelledAt !== null, cancelled);
      assert.equal(reservation.refundAmount !== null, cancelled);
      assert.equal(reservation.completedAt !== null, reservation.status === 'completed');
      if (cancelled) {
        const { cancelledAt, depositAmount, eventAt } = reservation;
        assert.ok(cancelledAt < eventAt);
        assert.equal(
          reservation.refundAmount,
          defaultRefundAmount(eventAt, depositAmount, cancelledAt),
        );
        assert.equal(reservation.cancelRevenue, depositAmount - reservation.refundAmount);
      }
    }
    for (const reservation of rows('choidolsang.reservations').filter(
      (row) => row.status === 'completed',
    )) {
      assert.ok(reservation.eventAt < reservation.completedAt);
    }
  });

  it('일정에서 바로 남긴 예약·고객이 있다 (ADR-0028)', () => {
    const inquiries = rows('choidolsang.inquiries');
    const withRecords = new Set(rows('choidolsang.inquiry_records').map((row) => row.inquiryId));
    const reservations = new Map(
      rows('choidolsang.reservations').map((row) => [row.inquiryId, row]),
    );
    const direct = inquiries.filter(
      (inquiry) => reservations.has(inquiry.id) && !withRecords.has(inquiry.id),
    );
    assert.ok(direct.length > 0);
    for (const inquiry of direct) {
      const reservation = reservations.get(inquiry.id);
      assert.equal(inquiry.inquiredOn, reservation.confirmedOn);
      assert.equal(inquiry.desiredConceptId, reservation.conceptId);
      assert.equal(inquiry.location, reservation.eventLocation);
    }
    assert.ok(inquiries.some((inquiry) => inquiry.kakaoNickname === null));
    assert.ok(
      inquiries.some(
        (inquiry) => inquiry.status === 'rejected' && inquiry.rejectionReason === null,
      ),
    );
    assert.ok(
      inquiries.some((inquiry) => inquiry.status === 'pending' && !withRecords.has(inquiry.id)),
    );
  });

  it('문의 날짜는 첫 기록 날짜와 같다', () => {
    const byInquiry = new Map();
    for (const record of rows('choidolsang.inquiry_records')) {
      const list = byInquiry.get(record.inquiryId) ?? [];
      list.push(record);
      byInquiry.set(record.inquiryId, list);
    }
    for (const inquiry of rows('choidolsang.inquiries')) {
      // 기록이 없는 문의(일정에서 바로 남긴 것, ADR-0028)는 등록 때 정한 날짜를 그대로 둔다.
      const records = byInquiry.get(inquiry.id);
      if (!records) {
        continue;
      }
      const first = [...records].sort(
        (a, b) => a.recordedOn.localeCompare(b.recordedOn) || a.createdAt - b.createdAt,
      )[0];
      assert.equal(first.recordedOn, inquiry.inquiredOn);
    }
  });

  it('미팅·매물 상태가 계약과 중단에서 계산한 값과 같고, 진행 중 계약은 미팅·매물마다 하나다', () => {
    const contracts = rows('goodplace.contracts');
    const links = rows('goodplace.meeting_listings');
    const meetings = new Map(rows('goodplace.meetings').map((row) => [row.id, row]));
    const linkKeys = new Set(links.map((link) => `${link.meetingId}:${link.listingId}`));

    for (const meeting of meetings.values()) {
      const own = contracts.filter((contract) => contract.meetingId === meeting.id);
      assert.equal(
        meeting.status,
        deriveMeetingStatus({
          contractStatuses: own.map((contract) => contract.status),
          isStopped: meeting.stoppedAt !== null,
        }),
      );
      assert.ok(own.filter((contract) => contract.status !== 'cancelled').length <= 1);
      assert.equal(meeting.inflowSourceDetail !== null, meeting.inflowSource === 'other');
    }
    for (const listing of rows('goodplace.listings')) {
      const own = contracts.filter((contract) => contract.listingId === listing.id);
      assert.ok(own.filter((contract) => contract.status !== 'cancelled').length <= 1);
      assert.equal(
        listing.status,
        deriveListingStatus({
          contractStatuses: own.map((contract) => contract.status),
          meetingStatuses: links
            .filter((link) => link.listingId === listing.id)
            .map((link) => meetings.get(link.meetingId).status),
        }),
      );
    }
    for (const contract of contracts) {
      assert.ok(linkKeys.has(`${contract.meetingId}:${contract.listingId}`));
      assert.ok(contract.balanceDueOn >= contract.contractedOn);
      assert.ok(contract.leaseEndOn > contract.leaseStartOn);
      assert.equal(contract.cancelledAt !== null, contract.status === 'cancelled');
      assert.equal(contract.cancelReason !== null, contract.status === 'cancelled');
      assertCompletedAt(contract);
    }
    for (const record of rows('goodplace.meeting_records')) {
      assert.ok(linkKeys.has(`${record.meetingId}:${record.listingId}`));
    }
  });

  it('미팅마다 일정이 있고 첫 미팅 일시는 가장 이른 일정이다 (ADR-0026)', () => {
    const schedules = rows('goodplace.meeting_schedules');
    const meetings = rows('goodplace.meetings');
    const keys = new Set(schedules.map((row) => `${row.meetingId}:${row.meetAt.toISOString()}`));
    assert.equal(keys.size, schedules.length);

    for (const meeting of meetings) {
      const own = schedules.filter((row) => row.meetingId === meeting.id);
      assert.ok(own.length >= 1, meeting.code);
      const earliest = Math.min(...own.map((row) => row.meetAt.getTime()));
      assert.equal(earliest, meeting.meetAt.getTime());

      if (meeting.status === 'stopped') {
        assert.equal(own.length, 1);
      }
    }

    // 여러 번 만난 미팅과 다음 미팅을 잡아 둔 미팅이 있다.
    const counts = new Map();
    for (const row of schedules) {
      counts.set(row.meetingId, (counts.get(row.meetingId) ?? 0) + 1);
    }
    assert.ok([...counts.values()].some((count) => count >= 3));
    assert.ok(
      schedules.some(
        (row) =>
          row.meetAt > NOW && meetings.find((meeting) => meeting.id === row.meetingId).meetAt < NOW,
      ),
    );
  });

  it('일정만 먼저 잡은 미팅은 필수 항목만 있고 기록·미팅 매물이 없다', () => {
    const records = rows('goodplace.meeting_records');
    const links = rows('goodplace.meeting_listings');
    const bare = rows('goodplace.meetings').filter((meeting) => meeting.interestArea === null);

    assert.ok(bare.length > 0);
    for (const meeting of bare) {
      assert.ok(meeting.title && meeting.meetAt > NOW && meeting.status === 'meeting');
      assert.equal(meeting.inflowSource, null);
      assert.equal(meeting.maxDeposit, null);
      assert.ok(!records.some((record) => record.meetingId === meeting.id));
      assert.ok(!links.some((link) => link.meetingId === meeting.id));
    }
  });

  it('계약취소 사유는 미팅 기록에도 남고, 완료 뒤 취소면 앞에 표시가 붙는다', () => {
    const cancelRecords = rows('goodplace.meeting_records').filter(
      (record) => record.kind === 'contract_cancelled',
    );
    for (const contract of rows('goodplace.contracts').filter(
      (row) => row.status === 'cancelled',
    )) {
      const content = contract.completedAt
        ? `[계약완료 뒤 취소] ${contract.cancelReason}`
        : contract.cancelReason;
      assert.ok(
        cancelRecords.some(
          (record) =>
            record.meetingId === contract.meetingId &&
            record.content === content &&
            record.recordedOn === toSeoulDateKey(contract.cancelledAt),
        ),
      );
    }
  });

  it('계약완료 뒤 취소한 예시가 있고, 미팅은 계약취소·매물은 미팅중이다', () => {
    const meetings = new Map(rows('goodplace.meetings').map((row) => [row.id, row]));
    const listings = new Map(rows('goodplace.listings').map((row) => [row.id, row]));
    const broken = rows('goodplace.contracts').filter(
      (row) => row.status === 'cancelled' && row.completedAt !== null,
    );

    assert.ok(broken.length >= 3);
    // 잔금일이 지난 것(확정수입에서 빠짐)과 아직인 것(예정수입에서 빠짐)이 모두 있다.
    assert.ok(broken.some((row) => row.balanceDueOn <= TODAY));
    assert.ok(broken.some((row) => row.balanceDueOn > TODAY));
    for (const contract of broken) {
      assert.equal(meetings.get(contract.meetingId).status, 'contract_cancelled');
      assert.equal(listings.get(contract.listingId).status, 'meeting');
    }
  });

  it('열린 알림은 지난 예약·잔금일이 지난 계약과 하나씩 맞는다', () => {
    const overdueReservations = rows('choidolsang.reservations')
      .filter((row) => row.status === 'reserved' && row.eventAt < NOW)
      .map((row) => `reservation-overdue:${row.id}`);
    const openReservationNotices = rows('choidolsang.notifications')
      .filter((row) => row.resolvedAt === null)
      .map((row) => row.sourceKey);
    assert.ok(overdueReservations.length > 0);
    assert.deepEqual(openReservationNotices.sort(), overdueReservations.sort());

    const overdueContracts = rows('goodplace.contracts')
      .filter((row) => row.status === 'contracting' && row.balanceDueOn < TODAY)
      .map((row) => `contract-overdue:${row.id}`);
    const openContractNotices = rows('goodplace.notifications')
      .filter((row) => row.resolvedAt === null)
      .map((row) => row.sourceKey);
    assert.ok(overdueContracts.length > 0);
    assert.deepEqual(openContractNotices.sort(), overdueContracts.sort());

    // 처리된 알림도 있고, 지워지기(30일) 전 것만 둔다.
    for (const key of ['choidolsang.notifications', 'goodplace.notifications']) {
      const resolved = rows(key).filter((row) => row.resolvedAt !== null);
      assert.ok(resolved.length > 0);
      for (const row of resolved) {
        assert.ok(NOW - row.resolvedAt < 30 * 24 * 60 * 60 * 1000);
        assert.ok(row.readAt >= row.createdAt && row.readAt <= row.resolvedAt);
      }
    }
  });

  it('지난·오늘·앞날짜가 고루 섞인다', () => {
    const eventKeys = rows('choidolsang.reservations').map((row) => toSeoulDateKey(row.eventAt));
    const meetKeys = rows('goodplace.meetings').map((row) => toSeoulDateKey(row.meetAt));
    for (const keys of [eventKeys, meetKeys]) {
      assert.ok(keys.some((key) => key < TODAY));
      assert.ok(keys.includes(TODAY));
      assert.ok(keys.some((key) => key > TODAY));
    }
    const balanceKeys = rows('goodplace.contracts').map((row) => row.balanceDueOn);
    assert.ok(balanceKeys.some((key) => key < TODAY) && balanceKeys.some((key) => key > TODAY));
  });

  it('등록·처리 시각은 지금보다 늦지 않다', () => {
    const processed = [
      'createdAt',
      'updatedAt',
      'completedAt',
      'cancelledAt',
      'readAt',
      'resolvedAt',
    ];
    const late = BUSINESS_TABLES.flatMap((table) =>
      rows(tableKey(table)).flatMap((row) =>
        processed
          .filter((column) => row[column] instanceof Date && row[column] > NOW)
          .map((column) => `${tableKey(table)}.${column}`),
      ),
    );
    assert.deepEqual(late, []);
  });
});

describe('formatManwon', () => {
  it('억 단위를 나눠 쓴다', () => {
    assert.equal(formatManwon(4500), '4500만원');
    assert.equal(formatManwon(10_000), '1억원');
    assert.equal(formatManwon(12_500), '1억 2500만원');
  });
});
