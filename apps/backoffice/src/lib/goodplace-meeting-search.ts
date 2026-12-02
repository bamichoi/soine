// 굿플레이스 일정 모달 [미팅 일정 추가]·[새 계약]의 미팅 찾기. 입력칸 하나로 케이스 번호·고객 이름·연락처를 받는다.
// 요청은 인자로 받아 순수하게 흐름만 맡는다(단위 테스트에서 가짜 요청을 넘긴다). 서버에 새 검색 API는 만들지 않는다.
import { normalizeCodeInput } from './code-input.ts';

/** 이름·연락처로 찾을 때 보여 줄 최대 개수 (첫 미팅 최근 순) */
export const MEETING_SEARCH_LIMIT = 10;

/** 미팅 목록 검색 항목 (백엔드 MEETING_SEARCH_FIELDS 중 둘) */
export type MeetingSearchField = 'phone' | 'customer';

export type MeetingSearchOutcome<TItem> =
  | { kind: 'found'; meeting: TItem }
  /** 여러 건. items는 첫 미팅 최근 순 최대 MEETING_SEARCH_LIMIT건 */
  | { kind: 'choices'; items: TItem[]; total: number }
  | { kind: 'not-found' };

export type MeetingSearchRequests<TItem> = {
  /** 케이스 번호로 미팅을 읽는다. 없으면 null */
  getByCode: (code: string) => Promise<TItem | null>;
  /** 미팅 목록 검색(field, q). 첫 미팅 최근 순 최대 MEETING_SEARCH_LIMIT건과 전체 개수 */
  search: (field: MeetingSearchField, q: string) => Promise<{ items: TItem[]; total: number }>;
};

/**
 * 번호로 못 찾았을 때 어떤 항목으로 찾을지. 숫자·공백·`-`·괄호·`+`로만 된 입력에서 숫자가 3자리 이상이면
 * 연락처(숫자만 넘김), 아니면 고객 이름으로 찾는다. 영문·한글이 섞인 입력(틀린 케이스 번호 등)은 이름으로 본다.
 */
export function pickMeetingSearch(query: string): { field: MeetingSearchField; q: string } {
  const digits = query.replace(/\D/g, '');
  const isPhoneLike = /^[\d\s\-()+]+$/.test(query);

  return isPhoneLike && digits.length >= 3
    ? { field: 'phone', q: digits }
    : { field: 'customer', q: query };
}

/**
 * 케이스 번호 형식이면 먼저 번호로 찾고, 형식이 아니거나 번호로 못 찾으면 연락처나 고객 이름으로 찾는다.
 * 한 건이면 바로 그 미팅을, 여러 건이면 고를 목록을 돌려준다.
 */
export async function findMeetingByCodeOrCustomer<TItem>(
  rawQuery: string,
  requests: MeetingSearchRequests<TItem>,
): Promise<MeetingSearchOutcome<TItem>> {
  const query = rawQuery.trim();

  if (!query) {
    return { kind: 'not-found' };
  }

  const code = normalizeCodeInput(query);

  if (code) {
    const meeting = await requests.getByCode(code);

    if (meeting) {
      return { kind: 'found', meeting };
    }
  }

  const { field, q } = pickMeetingSearch(query);
  const { items, total } = await requests.search(field, q);
  const [only] = items;

  if (!only) {
    return { kind: 'not-found' };
  }

  if (items.length === 1 && total <= 1) {
    return { kind: 'found', meeting: only };
  }

  return { items, kind: 'choices', total };
}

/** 새 계약을 시작할 수 있는 미팅 상태 (백엔드 CONTRACTABLE_MEETING_STATUSES와 같다) */
export const CONTRACTABLE_MEETING_STATUSES = ['meeting', 'contract_cancelled'] as const;

/** 일정을 더할 수 없는 미팅 상태 (진행중단) */
export const SCHEDULE_LOCKED_MEETING_STATUS = 'stopped';
