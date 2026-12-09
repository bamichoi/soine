// 초이돌상 문의 상세 버튼 고르기와 숨김 삭제 문구 (ADR-0030).
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).

type InquiryStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

/** 문의 상세 제목 줄 버튼 */
export type InquiryAction = 'edit' | 'reopen' | 'reject' | 'delete' | 'reserve' | 'reservationInfo';

type InquiryActionTarget = {
  status: InquiryStatus;
  /** 숨김 삭제 시각. 화면에 글자로 보이지 않고 버튼을 고르는 데만 쓴다. */
  deletedAt: string | null;
};

/** 숨김 삭제한 문의인지. 숨긴 문의는 읽기 전용이다(ADR-0030 Q-1). */
export function isHiddenInquiry(inquiry: { deletedAt: string | null }): boolean {
  return inquiry.deletedAt !== null;
}

function isClosedStatus(status: InquiryStatus): boolean {
  return status === 'confirmed' || status === 'cancelled';
}

/**
 * 제목 줄 버튼을 보이는 순서대로 고른다(보조 → 위험 → 주).
 * - 대기: [수정] [거절] [삭제] [예약 진행]
 * - 거절: [수정] [대기] [삭제] [예약 진행]
 * - 예약확정·취소: [수정] [삭제] [예약 정보]
 * - 숨긴 문의: 예약확정·취소면 [예약 정보]만, 대기·거절이면 버튼 없음
 */
export function getInquiryActions(inquiry: InquiryActionTarget): InquiryAction[] {
  const closed = isClosedStatus(inquiry.status);

  if (isHiddenInquiry(inquiry)) {
    return closed ? ['reservationInfo'] : [];
  }

  if (closed) {
    return ['edit', 'delete', 'reservationInfo'];
  }

  return ['edit', inquiry.status === 'pending' ? 'reject' : 'reopen', 'delete', 'reserve'];
}

/** 숨김 삭제 확인 창 본문. 줄마다 한 문단이다. 이어진 예약이 있으면 한 줄 더한다. */
export function getInquiryDeleteMessage(code: string, reservationCode: string | null): string[] {
  const lines = [
    `문의 ${code}을(를) 삭제할까요? 삭제한 문의는 목록과 검색에서 보이지 않고, 되살릴 수 없습니다.`,
  ];

  if (reservationCode) {
    lines.push('이어진 예약은 그대로 남습니다.');
  }

  return lines;
}

export const INQUIRY_DELETE_NOT_FOUND_MESSAGE = '문의를 찾을 수 없습니다. 목록으로 돌아가 주세요.';
