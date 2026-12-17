import type { Metadata } from 'next';
import { type ArchiveItem, ArchiveView } from '@/components/archive-view';
import { CtaBand } from '@/components/cta-band';
import { PageHead } from '@/components/page-head';
import {
  type ArchiveConcept,
  buildConceptChips,
  formatPhotoCaption,
  parseConceptParam,
  resolvePhotoConcepts,
} from '@/lib/archive';
import { getConcepts } from '@/lib/concepts';
import { getSlotGroup } from '@/lib/slots';

export const metadata: Metadata = {
  title: '작업',
};

type ArchivePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function loadConceptsSafely(): Promise<ArchiveConcept[]> {
  try {
    return (await getConcepts()).map(({ id, name }) => ({ id, name }));
  } catch {
    // 컨셉을 못 받아도 사진은 보여 준다(칩·설명의 컨셉 이름만 빠진다).
    return [];
  }
}

export default async function ArchivePage(props: ArchivePageProps) {
  const { concept } = await props.searchParams;
  const activeConceptId = parseConceptParam(concept);
  const [concepts, rawPhotos] = await Promise.all([loadConceptsSafely(), getSlotGroup('archive')]);

  const photos = resolvePhotoConcepts(rawPhotos, concepts);
  const conceptNames = new Map(concepts.map((item) => [item.id, item.name]));
  const items: ArchiveItem[] = photos.map((photo) => ({
    ...photo,
    caption: formatPhotoCaption(photo, conceptNames),
  }));

  return (
    <>
      <PageHead title="Archive" lead="지금까지 차린 돌상." />
      {items.length === 0 ? (
        <p className="px-(--gutter) pb-30 text-muted">사진을 준비하고 있어요.</p>
      ) : (
        <ArchiveView
          items={items}
          chips={buildConceptChips(concepts, photos)}
          activeConceptId={activeConceptId}
        />
      )}
      <CtaBand />
    </>
  );
}
