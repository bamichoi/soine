import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { KakaoInquiryButton } from '@/components/external-links';
import { SlotPicture } from '@/components/slot-picture';
import { type Concept, getConcept } from '@/lib/concepts';
import { conceptCoverKey, conceptPhotosKey } from '@/lib/image-slots';
import { getSlot, getSlotGroup } from '@/lib/slots';

type ConceptPageProps = { params: Promise<{ id: string }> };

type LoadResult = { status: 'ok'; concept: Concept } | { status: 'missing' } | { status: 'error' };

async function loadConcept(id: string): Promise<LoadResult> {
  try {
    const concept = await getConcept(id);
    return concept ? { status: 'ok', concept } : { status: 'missing' };
  } catch {
    return { status: 'error' };
  }
}

export async function generateMetadata(props: ConceptPageProps): Promise<Metadata> {
  const { id } = await props.params;
  const result = await loadConcept(id);
  return { title: result.status === 'ok' ? result.concept.name : '돌상 컨셉' };
}

const BACK_LINK = 'caps-label mb-4 inline-flex min-h-11 items-center text-muted';

export default async function ConceptDetailPage(props: ConceptPageProps) {
  const { id } = await props.params;
  const result = await loadConcept(id);

  if (result.status === 'missing') {
    notFound();
  }
  if (result.status === 'error') {
    return (
      <div className="px-(--gutter) pt-[calc(var(--header-h)+64px)] pb-30">
        <Link href="/concepts" className={BACK_LINK}>
          ← Concepts
        </Link>
        <p className="text-muted">컨셉을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
      </div>
    );
  }

  const { concept } = result;
  const defaultAlt = `${concept.name} 돌상`;
  const [cover, photos] = await Promise.all([
    getSlot(conceptCoverKey(concept.id), { defaultAlt }),
    getSlotGroup(conceptPhotosKey(concept.id), { defaultAlt }),
  ]);

  return (
    <div className="grid gap-8 pt-[calc(var(--header-h)+24px)] pb-20 md:grid-cols-[7fr_5fr] md:items-start md:gap-12 md:px-(--gutter)">
      <div className="relative aspect-[4/5] w-full md:col-start-1">
        <SlotPicture image={cover} sizes="(min-width: 768px) 58vw, 100vw" eager />
      </div>

      <div className="px-(--gutter) md:sticky md:top-[calc(var(--header-h)+24px)] md:col-start-2 md:row-span-2 md:row-start-1 md:px-0">
        <Link href="/concepts" className={BACK_LINK}>
          ← Concepts
        </Link>
        <h1 className="mb-8 font-serif text-[clamp(40px,6vw,64px)] leading-[1.05]">
          {concept.name}
        </h1>
        {concept.components.length > 0 ? (
          <dl className="mb-10 border-line border-t">
            <dt className="caps-label mt-5 mb-2.5">구성</dt>
            <dd>
              <ul className="columns-2 gap-x-6 text-sm">
                {concept.components.map((item) => (
                  <li key={item} className="break-inside-avoid py-[3px]">
                    {item}
                  </li>
                ))}
              </ul>
            </dd>
          </dl>
        ) : (
          <div className="mb-10 border-line border-t" />
        )}
        <KakaoInquiryButton label="이 컨셉으로 카카오톡 문의" blockOnMobile>
          이 컨셉으로 문의
        </KakaoInquiryButton>
      </div>

      {photos.length > 0 ? (
        <ul
          aria-label={`${concept.name} 사진`}
          className="grid grid-cols-2 gap-1 md:col-start-1 md:gap-1.5"
        >
          {photos.map((photo, index) => (
            <li
              key={photo.id}
              className={`relative w-full ${index === 0 ? 'col-span-2 aspect-[3/2]' : 'aspect-[4/5]'}`}
            >
              <SlotPicture
                image={photo}
                sizes={
                  index === 0 ? '(min-width: 768px) 58vw, 100vw' : '(min-width: 768px) 29vw, 50vw'
                }
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
