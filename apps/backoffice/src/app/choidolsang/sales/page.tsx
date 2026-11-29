import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ChoidolsangSalesDashboard } from '@/components/choidolsang-sales-dashboard';

export const metadata: Metadata = {
  title: '매출 | 초이돌상',
};

export default function ChoidolsangSalesPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">매출</h1>
      {/* 보고 있는 기간을 주소에서 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <ChoidolsangSalesDashboard />
      </Suspense>
    </div>
  );
}
