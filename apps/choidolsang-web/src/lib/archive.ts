// Archive 화면의 순수 로직: 컨셉 칩, 거르기, 설명 문구, 넓은 칸 배치 (명세 3-3, 5-4).

export type ArchiveConcept = { id: string; name: string };

export type ArchivePhoto = {
  id: string;
  wide: boolean;
  conceptId: string | null;
  /** `YYYY-MM` */
  takenAt: string | null;
};

/** 주소의 `?concept=` 값을 읽는다. 비었거나 여러 개면 첫 값, 없으면 null(전체). */
export function parseConceptParam(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = typeof first === 'string' ? first.trim() : '';
  return trimmed === '' ? null : trimmed;
}

/**
 * 사진의 컨셉 태그를 공개 컨셉 기준으로 정리한다.
 * 숨김 삭제되었거나 공개되지 않은 컨셉 태그는 없는 것으로 본다(전체에만 보인다).
 */
export function resolvePhotoConcepts<T extends ArchivePhoto>(
  photos: T[],
  concepts: ArchiveConcept[],
): T[] {
  const known = new Set(concepts.map((concept) => concept.id));
  return photos.map((photo) =>
    photo.conceptId && !known.has(photo.conceptId) ? { ...photo, conceptId: null } : photo,
  );
}

/** 칩에 보일 컨셉: 사진이 1장 이상 있는 컨셉만, 컨셉 표시 순서대로. (`전체` 칩은 화면에서 붙인다) */
export function buildConceptChips(
  concepts: ArchiveConcept[],
  photos: ArchivePhoto[],
): ArchiveConcept[] {
  const used = new Set(photos.map((photo) => photo.conceptId).filter(Boolean));
  return concepts.filter((concept) => used.has(concept.id));
}

/** 고른 컨셉의 사진만. null이면 전체. */
export function filterPhotos<T extends ArchivePhoto>(photos: T[], conceptId: string | null): T[] {
  if (conceptId === null) {
    return photos;
  }
  return photos.filter((photo) => photo.conceptId === conceptId);
}

/** 사진 아래 설명: `컨셉 이름 · 2026.11`. 둘 다 없으면 null(생략). */
export function formatPhotoCaption(
  photo: ArchivePhoto,
  conceptNames: Map<string, string>,
): string | null {
  const name = photo.conceptId ? conceptNames.get(photo.conceptId) : undefined;
  const date = photo.takenAt ? photo.takenAt.replace('-', '.') : undefined;
  const parts = [name, date].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * 넓은 사진(2칸)이 실제로 2칸을 차지할지 정한다.
 * 줄에 남은 칸이 1칸뿐이면 다음 줄로 밀려 빈칸이 생기므로, 그때는 1칸으로 돌린다.
 */
export function layoutWideCells(photos: Pick<ArchivePhoto, 'wide'>[], columns: number): boolean[] {
  let column = 0;
  return photos.map((photo) => {
    const span = photo.wide && columns >= 2 && columns - column >= 2 ? 2 : 1;
    column = (column + span) % columns;
    return span === 2;
  });
}

/** 크게 보기에서 앞뒤로 넘길 때의 다음 위치 (끝에서 처음으로 돈다). */
export function stepIndex(current: number, delta: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return (((current + delta) % total) + total) % total;
}
