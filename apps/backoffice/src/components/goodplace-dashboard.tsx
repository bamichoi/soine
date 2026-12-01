'use client';

import { DashboardFrame, InflowCard, RateCard } from '@/components/dashboard-parts';
import { getGoodplaceDashboard } from '@/lib/dashboard-api';

// 굿플레이스 대시보드 (docs/design/dashboard.md). 카드: ① 계약 성사률 ② 유입 비율
export function GoodplaceDashboard() {
  return (
    <DashboardFrame load={getGoodplaceDashboard}>
      {(data) => (
        <>
          <RateCard
            month={data.month}
            months={data.closing.months}
            noun="미팅"
            nounSubject="미팅이"
            title="계약 성사률"
            verb="계약"
            year={data.year}
          />
          <InflowCard inflow={data.inflow} />
        </>
      )}
    </DashboardFrame>
  );
}
