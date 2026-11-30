import type { Metadata } from 'next';
import { GuidePage } from '@/components/guide-page';
import { guideMetadata } from '@/lib/guide-metadata';

type GuidePageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: GuidePageProps): Promise<Metadata> {
  return guideMetadata('goodplace', (await params).slug);
}

// 사용 설명서 글 하나 (docs/design/backoffice-guide.md 6절). 없는 글 주소는 안내와 목차를 보인다.
export default async function GoodplaceGuideArticlePage({ params }: GuidePageProps) {
  return <GuidePage service="goodplace" slug={(await params).slug} />;
}
