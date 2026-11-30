import type { GuideArticlePart } from '@/content/guide/types';

// 알림 공통 부분 (ADR-0013·0016, notification-bell.tsx). 서비스 알림 종류는 서비스 파일이 뒤에 이어 붙는다.
export const commonNotificationsGuide: GuideArticlePart = {
  checkedOn: '2026-11-30',
  intro: '처리가 필요한 일이 생기면 머리글의 알림 종으로 알려 줘요.',
  scope: 'common',
  sections: [
    {
      callouts: [
        {
          text: '읽음 표시는 관리자 모두가 함께 써요. 다른 관리자가 읽은 알림은 나에게도 읽은 알림으로 보여요.',
          tone: 'note',
        },
      ],
      cautions: [
        '알림은 서비스마다 따로 와요. 지금 보고 있는 서비스의 알림만 보여요.',
        '알림은 일을 처리하면 저절로 사라져요. `모두 읽음`을 눌러도 처리하기 전에는 사라지지 않아요.',
        '알림은 화면을 옮길 때와 1분마다 새로 불러와요.',
      ],
      does: [
        '알림 종에 읽지 않은 알림 수가 보여요. 종을 누르면 알림 창이 열려요.',
        '알림마다 제목, 설명, 언제 왔는지(방금, N분 전 등)가 보여요. 읽지 않은 알림은 제목이 굵게 보여요.',
      ],
      tasks: [
        {
          steps: [
            '머리글의 알림 종을 눌러요.',
            '알림을 누르면 읽은 알림이 되고, 처리할 화면으로 바로 가요.',
            '그 화면에서 일을 처리하면 알림이 사라져요.',
          ],
          title: '알림 확인하기',
        },
        {
          steps: ['알림 창 위쪽 `모두 읽음`을 눌러요.'],
          title: '모두 읽음으로 바꾸기',
        },
      ],
      title: '알림 종',
    },
  ],
  title: '알림',
};
