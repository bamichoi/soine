import type { Metadata } from 'next';
import { ChoidolsangDashboard } from '@/components/choidolsang-dashboard';

export const metadata: Metadata = {
  title: '대시보드',
};

export default function ChoidolsangDashboardPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      {/* 화면 제목은 상단 현재 위치에 표시되므로, 제목은 보조기기용으로만 둔다. */}
      <h1 className="sr-only">대시보드</h1>
      <ChoidolsangDashboard />
    </div>
  );
}
