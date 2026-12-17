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

/** 홈 짧은 소개 (두 줄). */
export const HOME_INTRO = ['첫 생일상을 차립니다.', '집에서도, 연회장에서도.'];

/**
 * About 글·사진 묶음 문구.
 * TODO: 사용자에게 받을 값 — 아래 문구는 시안 자리표시다.
 */
export const ABOUT_STORIES: { title: string; paragraphs: string[] }[] = [
  {
    title: '한 상을 오래 기억하도록',
    paragraphs: [
      '초이돌상은 돌상을 빌려 드리고, 원하는 곳에 찾아가 차려 드립니다.',
      '(브랜드 소개 문단 자리. 2~3문장.)',
    ],
  },
  {
    title: '찾아가 차립니다',
    paragraphs: ['(출장 범위·방식 소개 자리.)'],
  },
];

/**
 * Contact 문구.
 * TODO: 사용자에게 받을 값 — 문의 순서 문구 확인, 답변 시간.
 */
export const CONTACT_COPY = {
  lead: '예약과 상담은 카카오톡 채널로 받습니다.',
  steps: [
    '날짜·장소·원하는 컨셉을 보내 주세요.',
    '가능 여부와 견적을 알려 드립니다.',
    '예약금을 받으면 확정됩니다.',
  ],
  replyHours: '답변 시간 OO:OO–OO:OO',
};
