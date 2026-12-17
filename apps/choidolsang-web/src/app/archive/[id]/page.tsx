import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SlotPicture } from '@/components/slot-picture';
import { getArchiveRecord, listArchiveRecordIds } from '@/lib/archive';
import type { ArchiveRecord } from '@/lib/archive-records';
import { getConcept } from '@/lib/concepts';

type ArchiveDetailProps = { params: Promise<{ id: string }> };

type LoadResult =
  | { status: 'ok'; record: ArchiveRecord }
  | { status: 'missing' }
  | { status: 'error' };

async function loadRecord(id: string): Promise<LoadResult> {
  try {
    const record = await getArchiveRecord(id);
    return record ? { status: 'ok', record } : { status: 'missing' };
  } catch {
    return { status: 'error' };
  }
}

/** 관련 컨셉이 지금 공개돼 있을 때만 링크를 단다 (숨긴 컨셉으로 가는 링크를 막는다). */
async function publicConceptId(conceptId: string | null): Promise<string | null> {
  if (!conceptId) {
    return null;
  }
  try {
    return (await getConcept(conceptId))?.id ?? null;
  } catch {
    return null;
  }
}

export async function generateStaticParams(): Promise<{ id: string }[]> {
  try {
    return (await listArchiveRecordIds()).map((id) => ({ id }));
  } catch {
    return [];
  }
}

export async function generateMetadata(props: ArchiveDetailProps): Promise<Metadata> {
  const { id } = await props.params;
  const result = await loadRecord(id);
  return { title: result.status === 'ok' ? result.record.title : '작업' };
}

/**
 * 기록 상세 (명세 10-4).
 * 데스크톱: 왼쪽 절반에 글(화면에 붙어 있음), 오른쪽 절반에 사진을 세로로 이어 붙인다.
 * 모바일: 글 아래 사진을 화면 폭으로 쌓는다.
 */
export default async function ArchiveDetailPage(props: ArchiveDetailProps) {
  const { id } = await props.params;
  const result = await loadRecord(id);

  if (result.status === 'missing') {
    notFound();
  }
  if (result.status === 'error') {
    return (
      <div className="px-(--gutter) pt-[100px] pb-20">
        <p className="text-muted">기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
      </div>
    );
  }

  const { record } = result;
  const conceptId = await publicConceptId(record.conceptId);

  return (
    <div className="md:flex md:items-start">
      <div className="px-(--gutter) pt-20 pb-[30px] md:sticky md:top-0 md:w-1/2 md:pt-[100px]">
        <div className="max-w-[370px]">
          <h1 className="text-[20px] leading-[normal]">{record.title}</h1>
          {record.desc ? (
            <p className="mt-[50px] whitespace-pre-line text-[14px] leading-[21px]">
              {record.desc}
            </p>
          ) : null}
          {conceptId ? (
            <Link
              href={`/concepts/${conceptId}`}
              className="mt-20 inline-block py-[5px] text-[12px] uppercase leading-[normal]"
            >
              <span className="link-underline">View concept</span>
            </Link>
          ) : null}
        </div>
      </div>
      {record.photos.length > 0 ? (
        <ul aria-label={`${record.title} 사진`} className="md:w-1/2">
          {record.photos.map((photo, index) => (
            <li key={photo.id} className="relative aspect-[2/3] w-full">
              <SlotPicture
                image={photo}
                sizes="(min-width: 768px) 50vw, 100vw"
                eager={index === 0}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
