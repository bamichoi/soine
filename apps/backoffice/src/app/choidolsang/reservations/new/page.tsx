import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ChoidolsangReservationCreate } from '@/components/choidolsang-reservation-form';
import { PageHead } from '@/components/page-parts';
import { parseDateKey } from '@/lib/calendar';

export const metadata: Metadata = {
  title: '예약 확정',
};

type NewReservationPageProps = {
  searchParams: Promise<{ inquiry?: string | string[]; date?: string | string[] }>;
};

// 예약은 항상 문의에서 만든다. 주소의 inquiry에 문의 번호가 온다.
// 일정 화면에서 오면 date(YYYY-MM-DD)도 온다. 틀린 date는 없는 것처럼 무시한다.
export default async function ChoidolsangNewReservationPage({
  searchParams,
}: NewReservationPageProps) {
  const params = await searchParams;
  const rawCode = params.inquiry;
  const eventDate = parseDateKey(typeof params.date === 'string' ? params.date : null) ?? undefined;
  const inquiryCode = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';

  if (!/^[0-9A-Z]{1,16}$/.test(inquiryCode)) {
    notFound();
  }

  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">예약</h1>
      <div className="max-w-4xl">
        <PageHead title="예약 확정" />
        <ChoidolsangReservationCreate eventDate={eventDate} inquiryCode={inquiryCode} />
      </div>
    </div>
  );
}
