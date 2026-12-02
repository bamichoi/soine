'use client';

import { DashboardFrame, DuplicateRateCard, RateCard } from '@/components/dashboard-parts';
import { getChoidolsangDashboard } from '@/lib/dashboard-api';

// 초이돌상 대시보드 (docs/design/dashboard.md). 카드: ① 예약 전환률 ② 중복 예약률
export function ChoidolsangDashboard() {
  return (
    <DashboardFrame load={getChoidolsangDashboard}>
      {(data) => (
        <>
          <RateCard
            month={data.month}
            months={data.conversion.months}
            noun="문의"
            nounSubject="문의가"
            title="예약 전환률"
            verb="예약"
            year={data.year}
          />
          <DuplicateRateCard month={data.month} months={data.conversion.months} year={data.year} />
        </>
      )}
    </DashboardFrame>
  );
}
