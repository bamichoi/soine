import type { GuideArticlePart } from '@/content/guide/types';

// 굿플레이스 알림 종류 (ADR-0016). 공통 알림 글(common/notifications.ts) 뒤에 이어 붙는다.
export const goodplaceNotificationsGuide: GuideArticlePart = {
  checkedOn: '2026-11-30',
  intro: '굿플레이스에서 오는 알림 종류예요.',
  scope: 'goodplace',
  sections: [
    {
      does: [
        '잔금일이 지났는데 아직 계약예정인 계약마다 알림이 하나씩 와요. 제목은 「매물 이름」 계약 처리가 필요해요예요.',
        '잔금일 다음 날 0시(한국 날짜로 하루가 바뀌는 때)부터 떠요.',
      ],
      related: ['contracts'],
      tasks: [
        {
          steps: [
            '알림을 눌러 그 계약 상세로 가요.',
            '잔금을 받았으면 `계약 완료`를, 계약이 깨졌으면 `계약 취소`를 눌러요.',
            '잔금일이 미뤄졌으면 `수정`에서 잔금일을 고쳐요. 새 잔금일이 오늘이거나 앞날이면 알림이 사라져요.',
          ],
          title: '계약 처리 알림을 받았을 때',
        },
      ],
      title: '계약 처리가 필요해요',
    },
  ],
  title: '알림',
};
