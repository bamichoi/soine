import type { Metadata } from 'next';
import { PageHead } from '@/components/page-parts';

export const metadata: Metadata = {
  title: '에이전트 | 초이돌상',
};

// 에이전트 화면 자리. 내용은 아직 없다.
export default function ChoidolsangAgentPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">에이전트</h1>
      <PageHead title="에이전트" />
    </div>
  );
}
