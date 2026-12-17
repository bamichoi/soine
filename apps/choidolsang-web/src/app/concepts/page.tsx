import type { Metadata } from 'next';
import Link from 'next/link';
import { CtaBand } from '@/components/cta-band';
import { PageHead } from '@/components/page-head';
import { SlotPicture } from '@/components/slot-picture';
import { type Concept, getConcepts } from '@/lib/concepts';
import { conceptCoverKey, type SlotImage } from '@/lib/image-slots';
import { getSlot } from '@/lib/slots';

export const metadata: Metadata = {
  title: '돌상 컨셉',
};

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
      <PageHead title="Concepts" lead="컨셉마다 상차림과 구성품이 다릅니다." />
      {cards === null ? (
        <p className="px-(--gutter) pb-30 text-muted">
          컨셉을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
        </p>
      ) : null}
      {cards?.length === 0 ? (
        <p className="px-(--gutter) pb-30 text-muted">컨셉을 준비하고 있어요.</p>
      ) : null}
      {cards && cards.length > 0 ? (
        <ul className="grid grid-cols-1 gap-x-1 gap-y-8 px-(--gutter) pb-20 md:grid-cols-3">
          {cards.map(({ concept, cover }) => (
            <li key={concept.id}>
              <Link href={`/concepts/${concept.id}`} className="group block">
                <div className="relative mb-2 aspect-[4/5] w-full">
                  <SlotPicture image={cover} sizes="(min-width: 768px) 33vw, 100vw" />
                </div>
                <h2 className="text-base group-hover:underline group-hover:underline-offset-4">
                  {concept.name}
                </h2>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <CtaBand />
    </>
  );
}
