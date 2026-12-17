import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ChoidolsangPortfolioSlot } from '@/components/choidolsang-portfolio-slot';

// 자리 이름은 API에서 오므로 불러온 뒤 화면이 문서 제목을 자리 이름으로 바꾼다.
export const metadata: Metadata = {
  title: '홈페이지',
};

/** 자리 키 모양(소문자·숫자·하이픈). 실제로 있는 자리인지는 백엔드가 본다 */
const SLOT_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type PortfolioSlotPageProps = {
  params: Promise<{ slotKey: string }>;
};

export default async function ChoidolsangPortfolioSlotPage({ params }: PortfolioSlotPageProps) {
  const { slotKey } = await params;

  if (slotKey.length > 120 || !SLOT_KEY_PATTERN.test(slotKey)) {
    notFound();
  }

  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      {/* 돌아가기 링크가 주소 값을 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <div className="max-w-4xl">
          <ChoidolsangPortfolioSlot slotKey={slotKey} />
        </div>
      </Suspense>
    </div>
  );
}
