// 일정 모달 [예약 일정 추가]의 문의 찾기. 입력칸 하나로 문의 번호나 카카오톡 닉네임을 받는다.
// 요청은 인자로 받아 순수하게 흐름만 맡는다(단위 테스트에서 가짜 요청을 넘긴다).
import { normalizeInquiryCodeInput } from './inquiry-code.ts';

/** 닉네임으로 찾을 때 보여 줄 최대 개수 (최근 문의일 순) */
export const NICKNAME_SEARCH_LIMIT = 10;

export type InquirySearchOutcome<TDetail, TItem> =
  | { kind: 'found'; inquiry: TDetail }
  /** 닉네임이 맞는 문의가 여러 건. items는 최근 문의일 순 최대 NICKNAME_SEARCH_LIMIT건 */
  | { kind: 'choices'; items: TItem[]; total: number }
  | { kind: 'not-found' };

export type InquirySearchRequests<TDetail, TItem extends { code: string }> = {
  /** 문의 번호로 상세를 읽는다. 없으면 null */
  getByCode: (code: string) => Promise<TDetail | null>;
  /** 카카오톡 닉네임 부분 일치로 찾는다. 최근 문의일 순 최대 NICKNAME_SEARCH_LIMIT건과 전체 개수 */
  searchByNickname: (nickname: string) => Promise<{ items: TItem[]; total: number }>;
};

/**
 * 문의 번호 형식이면 먼저 번호로 찾고, 형식이 아니거나 번호로 못 찾으면 닉네임 부분 일치로 찾는다.
 * 닉네임으로 한 건만 맞으면 바로 그 문의를, 여러 건이면 고를 목록을 돌려준다.
 */
export async function findInquiryByCodeOrNickname<TDetail, TItem extends { code: string }>(
  rawQuery: string,
  requests: InquirySearchRequests<TDetail, TItem>,
): Promise<InquirySearchOutcome<TDetail, TItem>> {
  const query = rawQuery.trim();

  if (!query) {
    return { kind: 'not-found' };
  }

  const code = normalizeInquiryCodeInput(query);

  if (code) {
    const inquiry = await requests.getByCode(code);

    if (inquiry) {
      return { inquiry, kind: 'found' };
    }
  }

  const { items, total } = await requests.searchByNickname(query);
  const [only] = items;

  if (!only) {
    return { kind: 'not-found' };
  }

  if (items.length === 1 && total <= 1) {
    const inquiry = await requests.getByCode(only.code);

    return inquiry ? { inquiry, kind: 'found' } : { kind: 'not-found' };
  }

  return { items, kind: 'choices', total };
}
