import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { BackToListLink } from '@/components/back-to-list-link';
import { ChoidolsangInquiryForm } from '@/components/choidolsang-inquiry-form';
import { ChoidolsangDirectReservationCreate } from '@/components/choidolsang-reservation-form';
import { PageHead } from '@/components/page-parts';
import { getSeoulToday } from '@/lib/choidolsang-inquiries-api';
import {
  readScheduleDate,
  readScheduleEntryType,
  SCHEDULE_ENTRY_LABELS,
  scheduleDayHref,
} from '@/lib/choidolsang-schedule-links';

type ScheduleEntryPageProps = {
  searchParams: Promise<{ type?: string | string[]; date?: string | string[] }>;
};

function first(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export async function generateMetadata({
  searchParams,
}: ScheduleEntryPageProps): Promise<Metadata> {
  const type = readScheduleEntryType(first((await searchParams).type));

  return { title: type ? SCHEDULE_ENTRY_LABELS[type].title : '일정 등록' };
}

// 일정 날짜 창의 [일정 등록]에서 고른 등록 폼 (ADR-0028).
// type=reservation: 돌잔치 예약 일정(바로 예약), rejected: 거절한 고객, pending: 예약하지 않은 고객.
// date(YYYY-MM-DD)는 고른 날이다. 저장·취소 뒤 일정의 그날 창으로 돌아간다.
export default async function ChoidolsangScheduleEntryPage({
  searchParams,
}: ScheduleEntryPageProps) {
  const params = await searchParams;
  const type = readScheduleEntryType(first(params.type));

  if (!type) {
    notFound();
  }

  // 주소에 날짜가 없거나 틀리면 한국 기준 오늘로 채운다.
  const date = readScheduleDate(first(params.date)) ?? getSeoulToday();

  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">일정</h1>
      {/* 문의 폼이 주소의 값을 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <div className="max-w-4xl">
          <div className="mb-2 md:hidden">
            <BackToListLink href={scheduleDayHref(date)} keepQuery={false} label="일정으로" />
          </div>
          <PageHead title={SCHEDULE_ENTRY_LABELS[type].title} />
          {type === 'reservation' ? (
            <ChoidolsangDirectReservationCreate eventDate={date} />
          ) : (
            <ChoidolsangInquiryForm schedule={{ date, type }} />
          )}
        </div>
      </Suspense>
    </div>
  );
}
