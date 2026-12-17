// 더미 아카이브 기록 (1차). 백오피스·백엔드가 준비되면 이 파일 대신 API 소스로 바꾼다.
// 사진은 이미지 슬롯(dummy-slots.ts의 `archive-{id}-cover`, `archive-{id}-photos`)에 있다.
// 설명(desc)은 사용자가 쓸 글이라 비워 둔다.
import type { ArchiveRecordSource, RawArchiveRecord } from '../lib/archive-records.ts';

const RECORDS: RawArchiveRecord[] = [
  { id: '2026-11-baekja', title: '2026.11 Baekja', conceptId: 'baekja', order: 1 },
  { id: '2026-10-moon-jar', title: '2026.10 Moon Jar', conceptId: 'moon-jar', order: 2 },
  { id: '2026-09-deulkkot', title: '2026.09 Deulkkot', conceptId: 'deulkkot', order: 3 },
  { id: '2026-08-hanok', title: '2026.08 Hanok', order: 4 },
  { id: '2026-07-garden', title: '2026.07 Garden', order: 5 },
];

export const dummyArchiveSource: ArchiveRecordSource = {
  listRecords() {
    return Promise.resolve(RECORDS);
  },
};
