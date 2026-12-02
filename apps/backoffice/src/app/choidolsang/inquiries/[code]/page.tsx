import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { BackToListLink } from '@/components/back-to-list-link';
import { ChoidolsangInquiryDetail } from '@/components/choidolsang-inquiry-detail';
import { Icon } from '@/components/icon';
import { FOCUS_CLASS_NAME } from '@/lib/ui';

const BACK_LINK_CLASS_NAME = `inline-flex cursor-pointer items-center gap-1.5 rounded-md text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)] ${FOCUS_CLASS_NAME}`;

type InquiryDetailPageProps = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
};

function parseCode(rawCode: string): string | null {
  const code = rawCode.toUpperCase();

  return /^[0-9A-Z]{1,16}$/.test(code) ? code : null;
}

export async function generateMetadata({ params }: InquiryDetailPageProps): Promise<Metadata> {
  const { code } = await params;

  return { title: `문의 ${parseCode(code) ?? ''}` };
}

export default async function ChoidolsangInquiryDetailPage({
  params,
  searchParams,
}: InquiryDetailPageProps) {
  const code = parseCode((await params).code);
  // 일정 화면의 [문의 추가]로 만든 문의면 '목록으로' 대신 '일정으로'(모든 화면 폭).
  const fromSchedule = (await searchParams).from === 'schedule';

  if (!code) {
    notFound();
  }

  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">문의</h1>
      {/* 목록에서 넘어온 검색·정렬 조건을 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <div className="max-w-4xl">
          {fromSchedule ? (
            <div className="mb-2">
              <Link className={BACK_LINK_CLASS_NAME} href="/choidolsang/schedule">
                <Icon className="size-4" name="arrow-left" />
                일정으로
              </Link>
            </div>
          ) : (
            <div className="mb-2 md:hidden">
              <BackToListLink href="/choidolsang/inquiries" />
            </div>
          )}
          <ChoidolsangInquiryDetail code={code} />
        </div>
      </Suspense>
    </div>
  );
}
