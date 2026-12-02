import { toPushMessage, toSafePushUrl, toTestPushMessage } from './push-messages';

describe('toPushMessage', () => {
  it('describes an overdue reservation with its code and Seoul event time only', () => {
    expect(
      toPushMessage('choidolsang', {
        createdAt: new Date('2026-11-28T05:00:00.000Z'),
        id: 'n-1',
        kind: 'reservation_overdue',
        linkPath: '/choidolsang/reservations/R7K3FQ9A',
        refCode: 'R7K3FQ9A',
      }),
    ).toEqual({
      badge: '/images/push/badge-96.png',
      body: '예약 R7K3FQ9A · 11.28 14:00 행사가 끝났어요.',
      icon: '/images/push/choidolsang-192.png',
      service: 'choidolsang',
      tag: 'choidolsang:n-1',
      title: '초이돌상 · 업무 완료가 필요해요',
      url: '/choidolsang/reservations/R7K3FQ9A',
    });
  });

  it('shows the balance due date (one day before the notification time) for an overdue contract', () => {
    // 잔금일 11.28 → 알림 시각 11.29 0시(한국 시각) = 11.28 15:00 UTC
    const message = toPushMessage('goodplace', {
      createdAt: new Date('2026-11-28T15:00:00.000Z'),
      id: 'n-2',
      kind: 'contract_overdue',
      linkPath: '/goodplace/contracts/c-1',
      refCode: 'K7K3FQ9A',
    });

    expect(message.title).toBe('굿플레이스 · 계약 처리가 필요해요');
    expect(message.body).toBe('케이스 K7K3FQ9A · 잔금일 11.28이 지났어요.');
    expect(message.icon).toBe('/images/push/goodplace-192.png');
  });

  it('describes an idle meeting without its (free text) title', () => {
    const message = toPushMessage('goodplace', {
      createdAt: new Date('2026-11-28T15:00:00.000Z'),
      id: 'n-3',
      kind: 'meeting_idle',
      linkPath: '/goodplace/meetings/K7K3FQ9A',
      refCode: 'K7K3FQ9A',
    });

    expect(message.title).toBe('굿플레이스 · 미팅 확인이 필요해요');
    expect(message.body).toBe('케이스 K7K3FQ9A · 미팅을 한 지 7일이 지났어요.');
  });

  it('sends a generic text for a kind it does not know yet', () => {
    const message = toPushMessage('goodplace', {
      createdAt: new Date(),
      id: 'n-4',
      kind: 'something_new',
      linkPath: '/goodplace',
      refCode: null,
    });

    expect(message.title).toBe('굿플레이스 · 새 알림이 있어요');
    expect(message.body).toBe('알림 종에서 확인해 주세요.');
  });

  it('opens only back office paths', () => {
    expect(toSafePushUrl('/goodplace/contracts/1', 'goodplace')).toBe('/goodplace/contracts/1');
    expect(toSafePushUrl('//evil.test/x', 'goodplace')).toBe('/goodplace');
    expect(toSafePushUrl('/\\evil.test', 'choidolsang')).toBe('/choidolsang');
    expect(toSafePushUrl('https://evil.test', 'choidolsang')).toBe('/choidolsang');
  });
});

describe('toTestPushMessage', () => {
  it('uses the app name and opens the back office root', () => {
    const message = toTestPushMessage(new Date('2026-12-02T03:00:00.000Z'));

    expect(message.title).toBe('소이네 · 시험 알림');
    expect(message.body).toBe('이 기기에서 푸시 알림을 받을 수 있어요.');
    expect(message.url).toBe('/');
  });
});
