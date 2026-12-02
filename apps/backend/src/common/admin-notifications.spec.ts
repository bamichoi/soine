import { type ExistingNotification, planNotificationSync } from './admin-notifications';

const DRAFT = {
  body: '2026.11.28 14:00 행사가 끝났어요. 업무 완료를 눌러 주세요.',
  createdAt: new Date('2026-11-28T05:00:00.000Z'),
  linkPath: '/choidolsang/reservations/R7K3FQ9A',
  refCode: 'R7K3FQ9A',
  sourceKey: 'reservation-overdue:reservation-1',
  title: '「김고객 님 돌상」 업무 완료가 필요해요',
};

function existing(overrides: Partial<ExistingNotification> = {}): ExistingNotification {
  return { ...DRAFT, resolvedAt: null, ...overrides };
}

describe('planNotificationSync', () => {
  it('creates a notification for a new source', () => {
    expect(planNotificationSync([DRAFT], [])).toEqual({ create: [DRAFT], update: [] });
  });

  it('leaves an unchanged open notification alone', () => {
    expect(planNotificationSync([DRAFT], [existing()])).toEqual({ create: [], update: [] });
  });

  it('reopens a resolved notification as unread and pushes it again (pushedAt: null)', () => {
    const plan = planNotificationSync([DRAFT], [existing({ resolvedAt: new Date() })]);

    expect(plan.update).toHaveLength(1);
    expect(plan.update[0]?.data).toMatchObject({ pushedAt: null, readAt: null, resolvedAt: null });
  });

  it('does not push again when only the name or date changes', () => {
    const plan = planNotificationSync([DRAFT], [existing({ title: '「이전이름 님 돌상」' })]);

    expect(plan.update).toHaveLength(1);
    expect(plan.update[0]?.data).not.toHaveProperty('pushedAt');
    expect(plan.update[0]?.data).not.toHaveProperty('readAt');
  });
});
