import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FollowUpList } from '@/components/follow-up-list';

export const metadata: Metadata = {
  title: '후속 평가 | 초이돌상',
};

export default function ChoidolsangFollowUpPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">후속 평가</h1>
      {/* 결과 거르기(?status=)를 URL에서 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <FollowUpList />
      </Suspense>
    </div>
  );
}
