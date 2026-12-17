// 화면이 쓰는 슬롯 조회 함수. 데이터 소스를 고르는 곳은 여기 한 곳뿐이다.
// 백엔드 API(DB·S3)로 바꿀 때는 dummySlotSource 대신 API 소스를 넣는다. 페이지 코드는 바뀌지 않는다.
import { dummySlotSource } from '../content/dummy-slots.ts';
import { createSlotReader } from './image-slots.ts';

const reader = createSlotReader(dummySlotSource);

export const getSlot = reader.getSlot;
export const getSlotGroup = reader.getSlotGroup;
