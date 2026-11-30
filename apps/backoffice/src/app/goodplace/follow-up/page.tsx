import type { Metadata } from 'next';
import { PageHead } from '@/components/page-parts';

export const metadata: Metadata = {
  title: '후속 평가 | 굿플레이스',
};

// 후속 평가 화면 자리. 내용은 아직 없다.
export default function GoodplaceFollowUpPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">후속 평가</h1>
      <PageHead title="후속 평가" />
    </div>
  );
}
