import type { GuideArticlePart } from '@/content/guide/types';

// 화면 코드(goodplace-schedule-calendar.tsx)를 읽고 쓴 글. 기획담당 검토 전.
export const goodplaceScheduleGuide: GuideArticlePart = {
  checkedOn: '2026-11-30',
  intro: '미팅, 계약, 잔금 날짜를 한 달 달력에 모아 봐요.',
  scope: 'goodplace',
  sections: [
    {
      cautions: [
        '진행중단된 미팅과 취소된 계약은 달력에 보이지 않아요.',
        '일정은 이 화면에서 고치지 않아요. 날짜를 바꾸려면 그 미팅이나 계약의 `수정`에서 바꿔요.',
      ],
      does: [
        '미팅은 미팅 일시, 계약은 계약일, 잔금은 잔금일 칸에 보여 줘요.',
        '날짜를 누르면 달력 아래에 그날 일정을 모아 보여 줘요.',
      ],
      related: ['meetings', 'contracts'],
      screen: 'main',
      tasks: [
        {
          steps: [
            '제목 줄 오른쪽 화살표로 이전 달·다음 달로 옮겨요.',
            '이번 달로 돌아오려면 `오늘`을 눌러요.',
          ],
          title: '다른 달 보기',
        },
        {
          steps: [
            '달력에서 날짜를 눌러요.',
            '달력 아래에 그날 일정이 보여요. 계약과 잔금은 `종일`로 먼저 오고, 미팅은 시각 순서로 와요.',
            '일정 줄을 누르면 미팅은 미팅 상세로, 계약과 잔금은 계약 상세로 가요.',
          ],
          title: '하루 일정 자세히 보기',
        },
      ],
      terms: [
        { meaning: '미팅 일시에 보여요. 미팅 제목이 함께 보여요.', term: '미팅' },
        { meaning: '계약일에 보여요. 대상 매물 이름이 함께 보여요.', term: '계약' },
        {
          meaning: '잔금일에 보여요. 하루 일정에서는 잔금 금액(만원)도 함께 보여요.',
          term: '잔금',
        },
        {
          meaning: '한 칸에 다 들어가지 않는 일정 수예요. 날짜를 누르면 모두 볼 수 있어요.',
          term: '+N건',
        },
      ],
      title: '일정',
    },
  ],
  title: '일정',
};
