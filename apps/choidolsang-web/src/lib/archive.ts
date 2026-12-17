// 화면이 쓰는 아카이브 기록 조회 함수. 기록 소스를 고르는 곳은 여기 한 곳뿐이다.
// 백엔드 API로 바꿀 때는 dummyArchiveSource 대신 API 소스를 넣는다. 페이지 코드는 바뀌지 않는다.
import { dummyArchiveSource } from '../content/dummy-archive.ts';
import { createArchiveReader } from './archive-records.ts';
import { getSlot, getSlotGroup } from './slots.ts';

const reader = createArchiveReader(dummyArchiveSource, { getSlot, getSlotGroup });

export const listArchiveRecords = reader.listRecords;
export const getArchiveRecord = reader.getRecord;
export const listArchiveRecordIds = reader.listRecordIds;
