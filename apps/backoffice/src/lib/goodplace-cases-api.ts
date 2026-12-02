import { AdminApiError, requestAdminApi } from '@/lib/admin-auth-api';
import type { GoodplaceListingOption } from '@/lib/goodplace-listings-api';
import type { GoodplaceContractStatus, GoodplaceMeetingStatus } from '@/lib/goodplace-status';
import { type ListQuery, type Paginated, withListParams } from '@/lib/list-query';

// 굿플레이스 미팅·계약 API. 계약은 미팅의 케이스 번호를 함께 쓴다.

export type { Paginated } from '@/lib/list-query';

export type CustomerRef = { code: string; name: string; phone: string };

export type LogRecord = { id: string; recordedOn: string; content: string; createdAt: string };

/** 기록 추가·수정. listingId가 null이면 관련 매물 없음 (수정할 때는 연결을 끊는다) */
export type MeetingRecordInput = { recordedOn: string; content: string; listingId: string | null };

export type InflowSource = 'naver_land' | 'instagram' | 'other';

export const INFLOW_SOURCE_LABELS: Record<InflowSource, string> = {
  instagram: '인스타그램',
  // biome-ignore lint/style/useNamingConvention: API 값 그대로 쓴다.
  naver_land: '네이버부동산',
  other: '기타',
};

export type MeetingRecordKind = 'note' | 'stopped' | 'resumed' | 'contract_cancelled';

export const MEETING_RECORD_KIND_LABELS: Record<MeetingRecordKind, string | null> = {
  // biome-ignore lint/style/useNamingConvention: API 값 그대로 쓴다.
  contract_cancelled: '계약취소 사유',
  note: null,
  resumed: '미팅재개 사유',
  stopped: '진행중단 사유',
};

export type MeetingRecord = LogRecord & {
  kind: MeetingRecordKind;
  /** 관련 매물 (선택) */
  listing: { id: string; code: string; name: string } | null;
};

export type MeetingSummary = {
  id: string;
  /** 케이스 번호 */
  code: string;
  title: string;
  customer: CustomerRef;
  /** 관심 상권. 아직 넣지 않았으면 null */
  interestArea: string | null;
  desiredBusiness: string | null;
  /** 예산 = 최대 보증금 + 최대 권리금. 둘 중 하나라도 없으면 null */
  budget: number | null;
  /** 첫 미팅 일시 (미팅 일정 중 가장 이른 시각) */
  meetAt: string;
  /** 다음 미팅 일시 (지금과 같거나 뒤인 일정 중 가장 이른 것). 없으면 null */
  nextMeetAt: string | null;
  /** 최근 미팅 일시 (지금보다 앞인 일정 중 가장 늦은 것). 없으면 null */
  lastMeetAt: string | null;
  status: GoodplaceMeetingStatus;
};

/** 미팅 일정 한 줄 (ADR-0026) */
export type MeetingSchedule = {
  id: string;
  meetAt: string;
  memo: string | null;
  /** N번째 미팅 (1부터) */
  sequence: number;
  updatedAt: string;
};

export type MeetingContract = {
  id: string;
  contractedOn: string;
  status: GoodplaceContractStatus;
  listing: { id: string; code: string; name: string };
};

/** 미팅 매물. contractStatus는 이 매물로 이 미팅에서 만든 가장 최근 계약의 상태 */
export type MeetingListing = GoodplaceListingOption & {
  addedAt: string;
  contractStatus: GoodplaceContractStatus | null;
};

export type MeetingDetail = MeetingSummary & {
  desiredPyeongMin: number | null;
  desiredPyeongMax: number | null;
  desiredFloor: string | null;
  desiredRent: number | null;
  maxDeposit: number | null;
  maxPremium: number | null;
  inflowSource: InflowSource | null;
  inflowSourceDetail: string | null;
  stoppedAt: string | null;
  /** 미팅 일정 (시각순, 1건 이상) */
  schedules: MeetingSchedule[];
  records: MeetingRecord[];
  listings: MeetingListing[];
  /** 이 미팅의 계약 (최근 순, 취소된 계약 포함) */
  contracts: MeetingContract[];
  /** 지금 새 계약을 만들 수 있는지 (미팅중이거나 계약이 취소된 뒤) */
  canStartContract: boolean;
  createdAt: string;
  updatedAt: string;
};

/** 미팅 수정. 필수는 제목뿐이고 나머지는 비우면 null (첫 미팅 일시는 미팅 일정에서 고친다) */
export type MeetingFieldsInput = {
  title: string;
  interestArea: string | null;
  desiredBusiness: string | null;
  desiredPyeongMin: number | null;
  desiredPyeongMax: number | null;
  desiredFloor: string | null;
  desiredRent: number | null;
  maxDeposit: number | null;
  maxPremium: number | null;
  inflowSource: InflowSource | null;
  inflowSourceDetail: string | null;
};

/** 새 미팅. 첫 미팅 일시로 첫 일정을 함께 만들고, 미팅 내용이 있으면 첫 기록이 된다 */
export type CreateMeetingInput = MeetingFieldsInput & {
  customerCode: string;
  /** 첫 미팅 일시 (시간대 포함 ISO 8601) */
  meetAt: string;
  content: string | null;
};

/** 미팅 수정 폼의 선택 묶음 id. 미팅 상세 [정보 채우기]가 수정 폼의 #later로 온다. */
export const MEETING_LATER_SECTION_ID = 'later';

/** 미팅 일정 더하기·고치기 */
export type MeetingScheduleInput = {
  /** 미팅 일시 (시간대 포함 ISO 8601) */
  meetAt: string;
  memo: string | null;
};

/** 미팅 일정 409의 이유 (백엔드 meeting-schedules.ts 오류 문구와 같다) */
export const MEETING_SCHEDULE_CONFLICTS = {
  lastSchedule: 'Cannot remove the only schedule',
  stopped: 'Meeting is stopped',
  taken: 'Meeting already has a schedule at this time',
} as const;

export type MeetingScheduleConflict = keyof typeof MEETING_SCHEDULE_CONFLICTS;

/** 오류가 미팅 일정 409이면 그 이유, 아니면 null */
export function getMeetingScheduleConflict(error: unknown): MeetingScheduleConflict | null {
  if (!(error instanceof AdminApiError) || error.status !== 409) {
    return null;
  }

  const entry = Object.entries(MEETING_SCHEDULE_CONFLICTS).find(
    ([, message]) => message === error.reason,
  );

  return (entry?.[0] as MeetingScheduleConflict | undefined) ?? null;
}

export type ContractSummary = {
  id: string;
  caseCode: string;
  contractedOn: string;
  customer: CustomerRef;
  listing: { code: string; name: string };
  commission: number;
  /** 잔금(만원) */
  balance: number;
  /** 잔금일 (YYYY-MM-DD) */
  balanceDueOn: string;
  status: GoodplaceContractStatus;
  /** 잔금일이 지났는데 아직 계약예정이라 계약완료·계약취소 처리가 필요하다 */
  needsAction: boolean;
};

export type ContractListResponse = Paginated<ContractSummary> & {
  /** 계약 처리가 필요한 계약 수 (검색·필터와 관계없이 전체) */
  needsActionCount: number;
};

/** 목록 할 일 필터: ?needs=action 이면 계약 처리가 필요한 계약만 */
export const CONTRACT_NEEDS_PARAM = 'needs';
export const CONTRACT_NEEDS_ACTION = 'action';
export const NEEDS_ACTION_LABEL = '처리 필요';

export type ContractDetail = Omit<ContractSummary, 'listing'> & {
  meeting: { code: string; title: string };
  listing: GoodplaceListingOption & { clientName: string; clientPhone: string };
  landlordName: string;
  landlordPhone: string;
  deposit: number;
  rent: number;
  premium: number;
  leaseStartOn: string;
  leaseEndOn: string;
  specialTerms: string | null;
  downPayment: number;
  isMyListing: boolean;
  isMyClient: boolean;
  cancelReason: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  /** 계약 히스토리: 이 계약이 속한 미팅의 로그 (날짜순) */
  history: MeetingRecord[];
  createdAt: string;
  updatedAt: string;
};

export type ContractFieldsInput = {
  contractedOn: string;
  landlordSameAsClient: boolean;
  landlordName?: string;
  landlordPhone?: string;
  deposit: number;
  rent: number;
  premium: number;
  leaseStartOn: string;
  leaseEndOn: string;
  specialTerms: string | null;
  downPayment: number;
  balance: number;
  balanceDueOn: string;
  commission: number;
  isMyListing: boolean;
  isMyClient: boolean;
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function getJson<T>(path: string): Promise<T> {
  return (await (await requestAdminApi(path)).json()) as T;
}

async function sendJson<T>(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const response = await requestAdminApi(path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? undefined : JSON_HEADERS,
    method,
  });

  return (await response.json()) as T;
}

// 미팅
const MEETINGS = 'goodplace/meetings';
const meetingPath = (code: string) => `${MEETINGS}/${encodeURIComponent(code)}`;

export const listMeetings = (query: ListQuery) =>
  getJson<Paginated<MeetingSummary>>(withListParams(MEETINGS, query));
export const getMeeting = (code: string) => getJson<MeetingDetail>(meetingPath(code));
export const createMeeting = (input: CreateMeetingInput) =>
  sendJson<MeetingDetail>(MEETINGS, 'POST', input);
export const updateMeeting = (code: string, input: MeetingFieldsInput) =>
  sendJson<MeetingDetail>(meetingPath(code), 'PATCH', input);
export const addMeetingRecord = (code: string, input: MeetingRecordInput) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/records`, 'POST', input);
export const updateMeetingRecord = (code: string, recordId: string, input: MeetingRecordInput) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/records/${recordId}`, 'PATCH', input);
export const addMeetingListing = (code: string, listingId: string) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/listings`, 'POST', { listingId });
/** 미팅 매물 빼기: 미팅과 매물의 연결만 끊는다. 계약이 걸린 매물은 뺄 수 없다(409). */
export const removeMeetingListing = (code: string, listingId: string) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/listings/${listingId}`, 'DELETE');
/** 미팅 일정 더하기. 진행중단 미팅·같은 시각 일정은 409 */
export const addMeetingSchedule = (code: string, input: MeetingScheduleInput) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/schedules`, 'POST', input);
export const updateMeetingSchedule = (
  code: string,
  scheduleId: string,
  input: MeetingScheduleInput,
) => sendJson<MeetingDetail>(`${meetingPath(code)}/schedules/${scheduleId}`, 'PATCH', input);
/** 미팅 일정 지우기(되돌릴 수 없음). 하나 남은 일정·진행중단 미팅은 409 */
export const removeMeetingSchedule = (code: string, scheduleId: string) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/schedules/${scheduleId}`, 'DELETE');
export const stopMeeting = (code: string, reason: string) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/stop`, 'POST', { reason });
export const resumeMeeting = (code: string, reason: string) =>
  sendJson<MeetingDetail>(`${meetingPath(code)}/resume`, 'POST', { reason });

// 계약
const CONTRACTS = 'goodplace/contracts';

export const listContracts = (query: ListQuery) =>
  getJson<ContractListResponse>(withListParams(CONTRACTS, query));
export const getContract = (id: string) => getJson<ContractDetail>(`${CONTRACTS}/${id}`);
/** 계약 진행: 미팅에서 매물 하나로 계약을 만든다. 미팅 매물에 없던 매물이면 함께 더한다. */
export const createContract = (
  input: ContractFieldsInput & { meetingCode: string; listingId: string },
) => sendJson<ContractDetail>(CONTRACTS, 'POST', input);
export const updateContract = (id: string, input: ContractFieldsInput) =>
  sendJson<ContractDetail>(`${CONTRACTS}/${id}`, 'PATCH', input);
export const completeContract = (id: string) =>
  sendJson<ContractDetail>(`${CONTRACTS}/${id}/complete`, 'POST');
export const cancelContract = (id: string, reason: string) =>
  sendJson<ContractDetail>(`${CONTRACTS}/${id}/cancel`, 'POST', { reason });
