import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHead } from '@/components/page-head';
import { SlotPicture } from '@/components/slot-picture';
import { type Concept, getConcepts } from '@/lib/concepts';
import { conceptCoverKey, type SlotImage } from '@/lib/image-slots';
import { getSlot } from '@/lib/slots';

export const metadata: Metadata = {
  title: '돌상 컨셉',
};

// 목록 격자 (명세 10-3): 화면 양 끝까지, 열 간격 5px·행 간격 15px. 1200px 이상 4열, 768~1199px 3열, 그 아래 2열.
const GRID =
  'grid grid-cols-2 gap-x-[5px] gap-y-[15px] pb-20 md:grid-cols-3 min-[1200px]:grid-cols-4';
const SIZES = '(min-width: 1200px) 25vw, (min-width: 768px) 33vw, 50vw';

type ConceptCard = { concept: Concept; cover: SlotImage | null };

async function loadCards(): Promise<ConceptCard[] | null> {
  try {
    const concepts = await getConcepts();
    return await Promise.all(
      concepts.map(async (concept) => ({
        concept,
        cover: await getSlot(conceptCoverKey(concept.id), { defaultAlt: `${concept.name} 돌상` }),
      })),
    );
  } catch {
    return null;
  }
}

export default async function ConceptsPage() {
  const cards = await loadCards();

  return (
    <>
      <PageHead title="Concepts" />
      {cards === null ? (
        <p className="px-(--gutter) pb-30 text-muted">
          컨셉을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
        </p>
      ) : null}
      {cards?.length === 0 ? (
        <p className="px-(--gutter) pb-30 text-muted">컨셉을 준비하고 있어요.</p>
      ) : null}
      {cards && cards.length > 0 ? (
        <ul className={GRID}>
          {cards.map(({ concept, cover }) => (
            <li key={concept.id}>
              <Link href={`/concepts/${concept.id}`} className="block">
                {/* 사진 칸: 세로 2:3, 사진이 없으면 회색 칸 */}
                <span className="relative block aspect-[2/3] w-full">
                  <SlotPicture image={cover} sizes={SIZES} tone="blank" />
                </span>
                <span className="mt-[15px] block px-(--gutter) text-[12px] leading-[normal]">
                  <span className="mb-[2px] block">{concept.name}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
