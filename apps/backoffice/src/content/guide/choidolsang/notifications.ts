import type { GuideArticlePart } from '@/content/guide/types';

// 초이돌상 알림 종류 (ADR-0013, apps/backend/src/choidolsang/notifications/notifications.service.ts).
// 공통 알림 글(common/notifications.ts) 뒤에 이어 붙는다. 푸시 문구 예는 백엔드 admin-push/push-messages.ts와 같게 쓴다(ADR-0027 5-2).
export const choidolsangNotificationsGuide: GuideArticlePart = {
  checkedOn: '2026-12-02',
  intro: '초이돌상에서 오는 알림 종류예요.',
  scope: 'choidolsang',
  sections: [
    {
      does: [
        '행사 일시가 지났는데 아직 예약중인 예약마다 알림이 하나씩 와요. 제목은 「예약자 이름 님 돌상」 업무 완료가 필요해요예요.',
        '행사 시각이 지나면 바로 떠요.',
        '이 알림은 푸시로도 와요. 예) 초이돌상 · 업무 완료가 필요해요 / 예약 R7K3FQ9A · 11.28 14:00 행사가 끝났어요.',
      ],
      related: ['reservations'],
      tasks: [
        {
          steps: [
            '알림을 눌러 그 예약 상세로 가요.',
            '행사를 마쳤으면 `업무 완료`를, 고객이 취소했으면 `예약 취소`를 눌러요.',
            '행사가 미뤄졌으면 `수정`에서 행사 날짜·시간을 고쳐요. 새 행사 일시가 앞날이면 알림이 사라져요.',
          ],
          title: '업무 완료 알림을 받았을 때',
        },
      ],
      title: '업무 완료가 필요해요',
    },
  ],
  title: '알림',
};
