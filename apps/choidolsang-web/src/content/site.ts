// 고객 사이트의 고정 문구·외부 주소·사업자 정보를 한곳에 모은다.
// 화면 코드는 값을 직접 쓰지 않고 여기서 읽는다.

/** 워드마크 표기. 표기를 바꾸려면 이 값만 고친다 (명세 4-4, 표기는 아직 확정 전). */
export const WORDMARK = 'choidolsang';

/** 한글 서비스 이름. 탭 제목·푸터 저작권·메뉴 한국어 이름에 쓴다. */
export const SITE_NAME = '초이돌상';

export const SITE_DESCRIPTION = '첫 생일상을 차립니다. 집에서도, 연회장에서도.';

/**
 * 외부 주소. 빈 문자열이면 그 링크·버튼을 숨기거나 비활성으로 둔다.
 * TODO: 사용자에게 받을 값 — 카카오톡 채널 주소, 인스타그램 주소.
 */
export const EXTERNAL_LINKS = {
  kakaoChannel: '',
  instagram: '',
};

/**
 * 푸터 사업자 정보. 값이 비어 있으면 자리표시(OOO)로 보인다.
 * TODO: 사용자에게 받을 값 — 상호, 대표, 사업자등록번호, 통신판매업 신고번호(신고 대상인지도 확인), 주소, 전화, 이메일.
 */
export const BUSINESS_INFO: { label: string; value: string }[] = [
  { label: '상호', value: 'OOO' },
  { label: '대표', value: 'OOO' },
  { label: '사업자등록번호', value: 'OOO-OO-OOOOO' },
  { label: '통신판매업', value: 'OOO' },
  { label: '주소', value: 'OOO' },
  { label: '전화', value: 'OOO-OOOO-OOOO' },
  { label: '이메일', value: 'OOO@OOO' },
];

/**
 * About 소개 글 (문단마다 한 줄씩).
 * TODO: 사용자에게 받을 값 — 아래는 자리표시다.
 */
export const ABOUT_INTRO: string[] = ['[소개 글 자리]'];

/**
 * Contact 문구.
 * TODO: 사용자에게 받을 값 — 답변 시간.
 */
export const CONTACT_COPY = {
  replyHours: '답변 시간 OO:OO–OO:OO',
};
