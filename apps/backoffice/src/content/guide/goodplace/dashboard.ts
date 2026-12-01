import type { GuideArticlePart } from '@/content/guide/types';

// 지표 정의: Issue #67(사용자 확정 2026-12-01). 근거: apps/backend/src/goodplace/dashboard/dashboard.service.ts.
export const goodplaceDashboardGuide: GuideArticlePart = {
  checkedOn: '2026-12-01',
  intro: '이번 달과 올해 달마다 미팅이 계약으로 얼마나 이어졌는지, 손님이 어디서 오는지 봐요.',
  scope: 'goodplace',
  sections: [
    {
      cautions: [
        '계약 성사률의 달은 미팅 일시(한국 시각) 기준이에요. 계약중인 계약은 아직 성사로 세지 않아요.',
        '유입 비율은 기간과 상관없이 지금까지의 모든 미팅을 유입 경로별로 센 거예요.',
        '비율은 반올림한 정수 %라 유입 비율의 합이 99%나 101%가 될 수 있어요.',
      ],
      does: [
        '계약 성사률은 그 달 미팅 중 계약완료된 계약이 있는 미팅의 비율이에요.',
        '큰 숫자는 이번 달 수치이고, 아래 막대는 올해 1월부터 이번 달까지 달마다의 수치예요.',
      ],
      related: ['meetings', 'contracts'],
      screen: 'main',
      tasks: [
        {
          steps: [
            '막대에 마우스를 올리거나 막대를 눌러 포커스하면 그 달 미팅 수와 계약 수가 보여요.',
          ],
          title: '달마다 수치 보기',
        },
      ],
      title: '대시보드',
    },
  ],
  title: '대시보드',
};
