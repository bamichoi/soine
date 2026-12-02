import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FollowUpNewView } from '@/components/follow-up-new';

export const metadata: Metadata = {
  title: '평가 시작',
};

export default function ChoidolsangFollowUpNewPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">후속 평가</h1>
      {/* 고른 후보(?candidate=)를 URL에서 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <FollowUpNewView />
      </Suspense>
    </div>
  );
}
