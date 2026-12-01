import type { GuideArticlePart } from '@/content/guide/types';

// 화면 코드(month-calendar.tsx)를 읽고 쓴 글. 기획담당 검토 전.
export const choidolsangScheduleGuide: GuideArticlePart = {
  checkedOn: '2026-11-30',
  intro: '예약을 행사 날짜에 맞춰 한 달 달력으로 모아 봐요.',
  scope: 'choidolsang',
  sections: [
    {
      cautions: [
        '취소환불된 예약은 달력에 보이지 않아요.',
        '일정은 이 화면에서 고치지 않아요. 행사 날짜를 바꾸려면 그 예약의 `수정`에서 바꿔요.',
      ],
      does: [
        '예약중과 완료 예약을 행사 날짜 칸에 보여 줘요. 칸에는 행사 시각과 행사 장소가 보여요. 모바일은 칸에 점으로 예약 수만 보여요.',
        '날짜를 누르면 달력 아래에 그날 예약을 모아 보여 줘요. 처음에는 오늘(다른 달이면 1일)이 골라져 있어요.',
      ],
      related: ['reservations'],
      screen: 'main',
      states: [
        {
          meaning: '아직 행사를 치르지 않았거나 업무 완료를 누르지 않은 예약이에요.',
          term: '예약중',
        },
        { meaning: '`업무 완료`를 누른 예약이에요.', term: '완료' },
      ],
      tasks: [
        {
          steps: [
            '제목 줄 오른쪽 화살표로 이전 달·다음 달로 옮겨요.',
            '오늘로 돌아오려면 `오늘`을 눌러요.',
          ],
          title: '다른 달 보기',
        },
        {
          steps: [
            '달력에서 날짜를 눌러요.',
            '달력 아래에 그날 예약이 행사 시각 순서로 보여요. 행사 장소, 돌상 컨셉, 예약자, 담당자가 함께 보여요.',
            '예약 줄을 누르면 예약 상세로 가요.',
          ],
          title: '하루 예약 자세히 보기',
        },
      ],
      terms: [
        {
          meaning: '한 칸에 다 들어가지 않는 예약 수예요. 날짜를 누르면 모두 볼 수 있어요.',
          term: '+N건',
        },
        {
          meaning: '그 예약을 맡은 사람이에요. 담당자를 고르지 않은 예전 예약은 미정으로 보여요.',
          term: '담당',
        },
      ],
      title: '일정',
    },
  ],
  title: '일정',
};
