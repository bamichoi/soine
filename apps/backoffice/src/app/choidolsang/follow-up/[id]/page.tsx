import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { BackToListLink } from '@/components/back-to-list-link';
import { FollowUpDetailView } from '@/components/follow-up-detail';
import { parseAgentId } from '@/lib/agent-api';

export const metadata: Metadata = {
  title: '후속 평가 상세 | 초이돌상',
};

type FollowUpDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ChoidolsangFollowUpDetailPage({ params }: FollowUpDetailPageProps) {
  const id = parseAgentId((await params).id);

  if (!id) {
    notFound();
  }

  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">후속 평가</h1>
      {/* 목록에서 넘어온 거르기 조건을 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <div className="max-w-4xl">
          <div className="mb-2 md:hidden">
            <BackToListLink href="/choidolsang/follow-up" />
          </div>
          <FollowUpDetailView id={id} />
        </div>
      </Suspense>
    </div>
  );
}
