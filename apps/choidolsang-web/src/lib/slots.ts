// 화면이 쓰는 슬롯 조회 함수. 데이터 소스를 고르는 곳은 여기 한 곳뿐이다.
// 백엔드 주소가 있으면 백오피스에서 올린 사진(API)을 쓰고, 올린 사진이 없는 자리는 더미를 쓴다.
import { dummySlotSource } from '../content/dummy-slots.ts';
import { createApiSlotSource } from './api-slot-source.ts';
import { createSlotReader } from './image-slots.ts';

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
const reader = createSlotReader(
  apiUrl ? createApiSlotSource(apiUrl, dummySlotSource) : dummySlotSource,
);

export const getSlot = reader.getSlot;
export const getSlotGroup = reader.getSlotGroup;
