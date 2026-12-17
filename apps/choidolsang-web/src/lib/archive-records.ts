// 아카이브 기록 조회 (명세 10-4). 아카이브는 사진 한 장이 아니라 '돌상 기록 한 건' 단위다.
// 기록의 글(제목·설명·관련 컨셉)은 기록 소스에서, 사진은 이미지 슬롯(`archive-{id}-cover`, `archive-{id}-photos`)에서 읽는다.
// 지금은 더미 모듈, 나중에 백오피스·백엔드 API 소스로 바꾼다.
import {
  archiveCoverKey,
  archivePhotosKey,
  cleanText,
  type SlotGroupItem,
  type SlotImage,
  type SlotReader,
} from './image-slots.ts';

/** 소스가 돌려주는 날것의 기록. 비었거나 틀린 값이 섞여 있을 수 있다. */
export type RawArchiveRecord = {
  id: string;
  title?: string | null;
  /** 관련 컨셉 id (선택) */
  conceptId?: string | null;
  /** 설명 (선택). 비어 있으면 화면에 그리지 않는다 */
  desc?: string | null;
  order?: number | null;
};

/** 기록 목록을 꺼내 오는 곳 */
export type ArchiveRecordSource = {
  listRecords(): Promise<RawArchiveRecord[]>;
};

/** 정리된 기록 글 */
export type ArchiveRecordInfo = {
  id: string;
  title: string;
  conceptId: string | null;
  desc: string | null;
};

/** 목록 칸 하나: 글 + 표지 */
export type ArchiveRecordCard = ArchiveRecordInfo & { cover: SlotImage | null };

/** 상세: 글 + 사진 묶음 */
export type ArchiveRecord = ArchiveRecordInfo & { photos: SlotGroupItem[] };

/** 주소에 쓰는 id 모양: 소문자·숫자·하이픈 */
const RECORD_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * 날것의 기록을 정리한다. id 모양이 틀리거나 제목이 없는 기록, 같은 id의 두 번째 기록은 뺀다.
 * 사람이 정한 order 순(같으면 받은 순)으로 세운다.
 */
export function normalizeArchiveRecords(
  raw: RawArchiveRecord[] | null | undefined,
): ArchiveRecordInfo[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const items: { info: ArchiveRecordInfo; order: number; index: number }[] = [];
  for (const [index, record] of raw.entries()) {
    const id = cleanText(record?.id);
    const title = cleanText(record?.title);
    if (!RECORD_ID_PATTERN.test(id) || title === '' || seen.has(id)) {
      continue;
    }
    seen.add(id);
    const order =
      typeof record.order === 'number' && Number.isFinite(record.order)
        ? record.order
        : Number.MAX_VALUE;
    items.push({
      index,
      order,
      info: {
        id,
        title,
        conceptId: cleanText(record.conceptId) || null,
        desc: cleanText(record.desc) || null,
      },
    });
  }
  items.sort((a, b) => a.order - b.order || a.index - b.index);
  return items.map(({ info }) => info);
}

export type ArchiveReader = {
  /** 목록(표지 포함). 기록 소스가 실패하면 던진다(화면에서 실패 문구를 보인다). */
  listRecords(): Promise<ArchiveRecordCard[]>;
  /** 기록 한 건(사진 묶음 포함). 없으면 null. 기록 소스가 실패하면 던진다. */
  getRecord(id: string): Promise<ArchiveRecord | null>;
  /** 정적 경로용 id 목록 */
  listRecordIds(): Promise<string[]>;
};

/**
 * 기록 소스와 슬롯 조회를 묶는다.
 * 표지 슬롯이 비면 사진 묶음 첫 장을 표지로 쓴다. 사진 alt가 비면 기록 제목을 쓴다.
 */
export function createArchiveReader(source: ArchiveRecordSource, slots: SlotReader): ArchiveReader {
  async function infos(): Promise<ArchiveRecordInfo[]> {
    return normalizeArchiveRecords(await source.listRecords());
  }

  return {
    async listRecords() {
      return Promise.all(
        (await infos()).map(async (info) => {
          const options = { defaultAlt: info.title };
          const cover =
            (await slots.getSlot(archiveCoverKey(info.id), options)) ??
            (await slots.getSlotGroup(archivePhotosKey(info.id), options))[0] ??
            null;
          return { ...info, cover };
        }),
      );
    },
    async getRecord(id) {
      const info = (await infos()).find((item) => item.id === id);
      if (!info) {
        return null;
      }
      const photos = await slots.getSlotGroup(archivePhotosKey(info.id), {
        defaultAlt: info.title,
      });
      return { ...info, photos };
    },
    async listRecordIds() {
      return (await infos()).map((info) => info.id);
    },
  };
}
