import type { Metadata } from 'next';
import { ChoidolsangPortfolioList } from '@/components/choidolsang-portfolio-list';

export const metadata: Metadata = {
  title: '홈페이지',
};

export default function ChoidolsangPortfolioPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">홈페이지</h1>
      <div className="max-w-4xl">
        <ChoidolsangPortfolioList />
      </div>
    </div>
  );
}
