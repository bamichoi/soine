import type { GuideArticlePart } from '@/content/guide/types';

// 지표 정의: Issue #67(사용자 확정 2026-12-01). 근거: apps/backend/src/choidolsang/dashboard/dashboard.service.ts.
export const choidolsangDashboardGuide: GuideArticlePart = {
  checkedOn: '2026-12-01',
  intro: '이번 달과 올해 달마다 문의가 예약으로 얼마나 이어졌는지 봐요.',
  scope: 'choidolsang',
  sections: [
    {
      cautions: [
        '달은 문의 날짜(한국 날짜) 기준이에요. 숨김 삭제한 문의는 세지 않아요.',
        '예약을 만들었다가 취소환불한 문의도 예약으로 이어진 것으로 세요.',
        '비율은 반올림한 정수 %예요. 문의가 없는 달은 `-`로 보여요.',
      ],
      does: [
        '예약 전환률은 그 달 문의 중 예약이 만들어진 문의의 비율이에요.',
        '큰 숫자는 이번 달 수치이고, 아래 막대는 올해 1월부터 이번 달까지 달마다의 수치예요.',
      ],
      related: ['inquiries', 'reservations'],
      screen: 'main',
      tasks: [
        {
          steps: [
            '막대에 마우스를 올리거나 막대를 눌러 포커스하면 그 달 문의 수와 예약 수가 보여요.',
          ],
          title: '달마다 수치 보기',
        },
      ],
      title: '대시보드',
    },
  ],
  title: '대시보드',
};
