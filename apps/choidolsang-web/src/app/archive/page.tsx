import type { Metadata } from 'next';
import Link from 'next/link';
import { Pagination } from '@/components/pagination';
import { SlotPicture } from '@/components/slot-picture';
import { listArchiveRecords } from '@/lib/archive';
import type { ArchiveRecordCard } from '@/lib/archive-records';
import { paginate, readPageParam } from '@/lib/pagination';

export const metadata: Metadata = {
  title: '작업',
};

async function loadCards(): Promise<ArchiveRecordCard[] | null> {
  try {
    return await listArchiveRecords();
  } catch {
    return null;
  }
}

/** 한 쪽에 보일 기록 수 (2열 × 5줄) */
const PAGE_SIZE = 10;

type ArchivePageProps = {
  searchParams: Promise<{ page?: string | string[] }>;
};

/** 기록 목록 (명세 10-4): 제목 없이 2열, 칸 사이 간격 없이 화면 양 끝까지. 아래 쪽 나눔 (10-6) */
export default async function ArchivePage({ searchParams }: ArchivePageProps) {
  const [cards, params] = await Promise.all([loadCards(), searchParams]);
  const current = cards ? paginate(cards, readPageParam(params.page), PAGE_SIZE) : null;

  return (
    <div className="pt-[100px] pb-20">
      <h1 className="sr-only">Archive</h1>
      {cards === null ? (
        <p className="px-(--gutter) text-muted">
          기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
        </p>
      ) : null}
      {cards?.length === 0 ? (
        <p className="px-(--gutter) text-muted">기록을 준비하고 있어요.</p>
      ) : null}
      {current && current.items.length > 0 ? (
        <>
          <ul className="animate-photos-in grid grid-cols-2">
            {current.items.map((card) => (
              <li key={card.id} className="pb-10">
                <Link href={`/archive/${card.id}`} className="group block">
                  <span className="relative block aspect-[512/635] w-full transition-opacity duration-500 group-hover:opacity-85">
                    <SlotPicture image={card.cover} sizes="50vw" tone="blank" />
                  </span>
                  <span className="mt-4 block px-(--gutter) text-[12px] leading-[normal] md:text-[13px]">
                    {card.title}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination basePath="/archive" page={current.page} totalPages={current.totalPages} />
        </>
      ) : null}
    </div>
  );
}
