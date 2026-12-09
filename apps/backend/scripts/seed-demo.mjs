// 운영 시연용 임시 데이터 (Issue #25). 초이돌상·굿플레이스 업무 테이블을 모두 채운다.
// 사용법: pnpm --filter @soine/backend seed:demo  (운영 이미지 안에서는 node scripts/seed-demo.mjs)
//
// - 두 서비스 업무 테이블(choidolsang.*, goodplace.*) 중 하나라도 행이 있으면 아무것도 넣지 않고
//   "skipped"를 찍은 뒤 종료 코드 0으로 끝낸다(실수로 두 번 넣지 않게).
// - advisory lock을 잡은 트랜잭션 하나로 넣는다. 중간에 실패하면 ROLLBACK해서 아무것도 남지 않는다.
// - admin 스키마(관리자·권한·세션)는 읽지도 쓰지도 않는다. 예약 담당자는 enum이라 관리자를 가리키지 않는다.
// - 데이터를 지우는 코드는 없다. 시연 뒤 비우기는 별도 Issue로 한다.
// - 무작위값은 시드를 고정해 같은 날 돌리면 같은 데이터가 나온다. 날짜는 실행 시각(한국 날짜) 기준이다.
// - 앱 규칙을 따른다: 예약 번호 = 문의 번호(문의 하나에 예약 하나), 환불액은 환불 규칙(ADR-0012),
//   미팅·매물 상태는 계약·중단 여부에서 계산(status-sync.ts), 한 미팅·한 매물에 진행 중(계약중·계약완료)
//   계약은 하나, 알림은 앱이 만드는 모양 그대로(ADR-0013, ADR-0016).
// - 전화번호는 허구 번호(010-0000-xxxx 등), 접속 정보는 출력하지 않는다.
//
// 입력(환경변수):
//   DATABASE_URL     접속 문자열. 운영의 sslmode=verify-full&sslrootcert=... 도 pg가 그대로 읽는다.
//   DEMO_SEED        (선택) 무작위 시드 정수. 없으면 DEFAULT_SEED
import { pathToFileURL } from 'node:url';
import 'dotenv/config';
import pg from 'pg';

export const DEFAULT_SEED = 20_261_130;
// 시연 데이터 넣기를 한 번에 하나만 하도록 잡는 트랜잭션 잠금 번호. 다른 곳에서 쓰지 않는다.
export const SEED_DEMO_LOCK_KEY = 170_025_001;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const SEOUL_OFFSET_MS = 9 * HOUR_MS;
// 처리된 알림은 30일 뒤 지워지므로(RESOLVED_NOTIFICATION_RETENTION_DAYS) 그보다 짧게 둔다.
const RESOLVED_NOTIFICATION_WINDOW_DAYS = 28;
// Crockford Base32. 서비스 코드(common/random-code.ts, inquiry-code.ts)와 같은 글자·길이다.
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 8;

// ─────────────────────────────── 넣는 테이블 ───────────────────────────────

const CS = '"choidolsang"';
const GP = '"goodplace"';

/** 넣는 순서대로 둔다(외래키). casts는 enum·배열·날짜 컬럼의 형 변환이다. */
export const BUSINESS_TABLES = [
  {
    casts: {},
    columns: ['id', 'name', 'components', 'price', 'deletedAt', 'createdAt', 'updatedAt'],
    schema: 'choidolsang',
    table: 'concepts',
  },
  {
    casts: {
      inquiredOn: 'date',
      rejectionCategory: `${CS}."rejection_category"`,
      status: `${CS}."inquiry_status"`,
    },
    columns: [
      'id',
      'code',
      'inquiredOn',
      'kakaoNickname',
      'desiredReservationAt',
      'location',
      'desiredConceptId',
      'status',
      'rejectionCategory',
      'rejectionReason',
      'deletedAt',
      'createdAt',
      'updatedAt',
    ],
    schema: 'choidolsang',
    table: 'inquiries',
  },
  {
    casts: { recordedOn: 'date' },
    columns: ['id', 'inquiryId', 'recordedOn', 'content', 'createdAt'],
    schema: 'choidolsang',
    table: 'inquiry_records',
  },
  {
    casts: {
      assignees: `${CS}."reservation_assignee"[]`,
      babyGender: `${CS}."baby_gender"`,
      confirmedOn: 'date',
      status: `${CS}."reservation_status"`,
    },
    columns: [
      'id',
      'code',
      'inquiryId',
      'customerName',
      'customerPhone',
      'eventAt',
      'eventLocation',
      'babyName',
      'babyGender',
      'conceptId',
      'guestCount',
      'hasSnap',
      'requests',
      'extraComponents',
      'totalAmount',
      'depositAmount',
      'confirmedOn',
      'status',
      'assignees',
      'cancelledAt',
      'refundAmount',
      'cancelRevenue',
      'completedAt',
      'createdAt',
      'updatedAt',
    ],
    schema: 'choidolsang',
    table: 'reservations',
  },
  {
    casts: { category: `${CS}."expense_category"` },
    columns: ['id', 'reservationId', 'position', 'category', 'amount', 'createdAt', 'updatedAt'],
    schema: 'choidolsang',
    table: 'reservation_expenses',
  },
  {
    casts: { kind: `${CS}."notification_kind"` },
    columns: [
      'id',
      'kind',
      'title',
      'body',
      'refCode',
      'linkPath',
      'sourceKey',
      'createdAt',
      'readAt',
      'resolvedAt',
    ],
    schema: 'choidolsang',
    table: 'notifications',
  },
  {
    casts: {},
    columns: ['id', 'code', 'name', 'phone', 'memo', 'createdAt', 'updatedAt'],
    schema: 'goodplace',
    table: 'customers',
  },
  {
    casts: { status: `${GP}."listing_status"` },
    columns: [
      'id',
      'code',
      'name',
      'address',
      'areaM2',
      'floor',
      'rent',
      'deposit',
      'premium',
      'hasParking',
      'restroomCount',
      'features',
      'clientName',
      'clientPhone',
      'status',
      'createdAt',
      'updatedAt',
    ],
    schema: 'goodplace',
    table: 'listings',
  },
  {
    casts: { inflowSource: `${GP}."inflow_source"`, status: `${GP}."meeting_status"` },
    columns: [
      'id',
      'code',
      'customerId',
      'title',
      'interestArea',
      'desiredBusiness',
      'desiredPyeongMin',
      'desiredPyeongMax',
      'desiredFloor',
      'desiredRent',
      'maxDeposit',
      'maxPremium',
      'inflowSource',
      'inflowSourceDetail',
      'meetAt',
      'stoppedAt',
      'status',
      'createdAt',
      'updatedAt',
    ],
    schema: 'goodplace',
    table: 'meetings',
  },
  {
    casts: {},
    columns: ['id', 'meetingId', 'meetAt', 'memo', 'createdAt', 'updatedAt'],
    schema: 'goodplace',
    table: 'meeting_schedules',
  },
  {
    casts: {},
    columns: ['meetingId', 'listingId', 'createdAt'],
    schema: 'goodplace',
    table: 'meeting_listings',
  },
  {
    casts: { kind: `${GP}."meeting_record_kind"`, recordedOn: 'date' },
    columns: [
      'id',
      'meetingId',
      'kind',
      'recordedOn',
      'content',
      'listingId',
      'createdAt',
      'updatedAt',
    ],
    schema: 'goodplace',
    table: 'meeting_records',
  },
  {
    casts: {
      balanceDueOn: 'date',
      contractedOn: 'date',
      leaseEndOn: 'date',
      leaseStartOn: 'date',
      status: `${GP}."contract_status"`,
    },
    columns: [
      'id',
      'meetingId',
      'listingId',
      'contractedOn',
      'landlordName',
      'landlordPhone',
      'deposit',
      'rent',
      'premium',
      'leaseStartOn',
      'leaseEndOn',
      'specialTerms',
      'downPayment',
      'balance',
      'balanceDueOn',
      'commission',
      'isMyListing',
      'isMyClient',
      'status',
      'cancelReason',
      'completedAt',
      'cancelledAt',
      'createdAt',
      'updatedAt',
    ],
    schema: 'goodplace',
    table: 'contracts',
  },
  {
    casts: { kind: `${GP}."notification_kind"` },
    columns: [
      'id',
      'kind',
      'title',
      'body',
      'refCode',
      'linkPath',
      'sourceKey',
      'createdAt',
      'readAt',
      'resolvedAt',
    ],
    schema: 'goodplace',
    table: 'notifications',
  },
];

export function tableKey(table) {
  return `${table.schema}.${table.table}`;
}

// ─────────────────────────────── 무작위·날짜 도구 ───────────────────────────────

/** 시드를 고정할 수 있는 무작위 수(mulberry32). */
export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const shuffle = (list) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = int(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  return {
    chance: (probability) => next() < probability,
    int,
    next,
    pick,
    sample: (list, count) => shuffle(list).slice(0, count),
    shuffle,
  };
}

/** 시각의 한국 날짜 (YYYY-MM-DD) */
export function toSeoulDateKey(date) {
  return new Date(date.getTime() + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(key, days) {
  return new Date(Date.parse(`${key}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(fromKey, toKey) {
  return Math.round((Date.parse(toKey) - Date.parse(fromKey)) / DAY_MS);
}

function minKey(...keys) {
  return keys.reduce((a, b) => (a < b ? a : b));
}

/** 한국 날짜·시각을 Date로 */
function seoulTime(key, hour, minute = 0) {
  return new Date(
    Date.parse(`${key}T00:00:00.000Z`) - SEOUL_OFFSET_MS + hour * HOUR_MS + minute * MINUTE_MS,
  );
}

function latest(...dates) {
  return new Date(Math.max(...dates.map((date) => date.getTime())));
}

function plusMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * MINUTE_MS);
}

/** 잔금일이 지난 계약이 처리가 필요해진 시각: 잔금일 다음 날 0시(한국 시각) (contracts/overdue.ts) */
function contractOverdueSince(balanceDueOn) {
  return new Date(Date.parse(`${balanceDueOn}T00:00:00.000Z`) + DAY_MS - SEOUL_OFFSET_MS);
}

function createContext(now, seed) {
  const rng = createRandom(seed);
  const today = toSeoulDateKey(now);
  const usedCodes = new Set();
  const latestPast = () => new Date(now.getTime() - MINUTE_MS);

  /** 지금보다 늦지 않게 자른다. lower가 있으면 그보다 이르지 않게 둔다. */
  const past = (date, lower) => {
    const upper = latestPast();
    let value = date.getTime() > upper.getTime() ? upper : date;
    if (lower && value.getTime() <= lower.getTime()) {
      value = new Date(Math.min(lower.getTime() + MINUTE_MS, upper.getTime()));
    }
    return value;
  };

  return {
    /** 그날(한국 날짜) fromHour ~ toHour 사이 무작위 시각. 오늘이면 지금보다 늦지 않게 */
    at(key, fromHour = 9, toHour = 20) {
      const start = seoulTime(key, fromHour).getTime();
      let end = seoulTime(key, toHour).getTime();
      let begin = start;
      if (key === today) {
        end = Math.min(end, latestPast().getTime());
        if (end < begin) {
          begin = seoulTime(key, 0).getTime();
        }
      }
      const span = Math.max(0, end - begin);
      return new Date(begin + Math.floor(rng.next() * (span / MINUTE_MS)) * MINUTE_MS);
    },
    /** 서비스 코드와 같은 8자리 Crockford Base32. 테이블을 통틀어 겹치지 않게 */
    code() {
      for (;;) {
        const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[rng.int(0, 31)]).join(
          '',
        );
        if (!usedCodes.has(code)) {
          usedCodes.add(code);
          return code;
        }
      }
    },
    now,
    past,
    rng,
    today,
    /** 시드로 만든 UUID v4 */
    uuid() {
      const bytes = Array.from({ length: 16 }, () => rng.int(0, 255));
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    },
  };
}

/** 겹치지 않는 허구 휴대폰 번호. prefix는 010 + 4자리(예: 0100000 → 010-0000-xxxx) */
function createPhoneBook(rng, prefix) {
  const suffixes = rng.shuffle(Array.from({ length: 10_000 }, (_, index) => index));
  let cursor = 0;
  return () => {
    const suffix = suffixes[cursor];
    cursor += 1;
    return `${prefix}${String(suffix).padStart(4, '0')}`;
  };
}

/** 겹치지 않는 한국어 이름 */
function createNameBook(rng) {
  const used = new Set();
  return () => {
    for (;;) {
      const name = `${rng.pick(SURNAMES)}${rng.pick(GIVEN_NAMES)}`;
      if (!used.has(name)) {
        used.add(name);
        return name;
      }
    }
  };
}

/** 같은 값을 두 번 내지 않는 생성기. 다 쓰면 숫자를 붙인다. */
function unique(make) {
  const used = new Set();
  return (...args) => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const value = make(...args);
      if (!used.has(value)) {
        used.add(value);
        return value;
      }
    }
    const value = `${make(...args)} ${used.size + 1}`;
    used.add(value);
    return value;
  };
}

// ─────────────────────────────── 글감 ───────────────────────────────

const SURNAMES = [
  '김',
  '이',
  '박',
  '최',
  '정',
  '강',
  '조',
  '윤',
  '장',
  '임',
  '한',
  '오',
  '서',
  '신',
  '권',
  '황',
  '안',
  '송',
  '류',
  '전',
  '홍',
  '고',
  '문',
  '양',
  '손',
  '배',
  '백',
  '허',
  '남',
  '심',
];

const GIVEN_NAMES = [
  '민준',
  '서준',
  '도윤',
  '예준',
  '시우',
  '하준',
  '주원',
  '지호',
  '준우',
  '준서',
  '건우',
  '도현',
  '현우',
  '우진',
  '선우',
  '서진',
  '연우',
  '정우',
  '승우',
  '승현',
  '시윤',
  '준혁',
  '지환',
  '승민',
  '유찬',
  '민성',
  '준영',
  '진우',
  '수현',
  '재윤',
  '동현',
  '태윤',
  '서연',
  '서윤',
  '지우',
  '서현',
  '민서',
  '하은',
  '하윤',
  '윤서',
  '지유',
  '지민',
  '채원',
  '지아',
  '수아',
  '다은',
  '은서',
  '예은',
  '수빈',
  '소율',
  '예린',
  '지원',
  '하린',
  '유나',
  '가은',
  '채은',
  '윤아',
  '민지',
  '서영',
  '수민',
  '예진',
  '혜원',
  '소연',
  '지현',
  '은지',
  '미경',
  '정훈',
  '성민',
  '영수',
  '경민',
  '상우',
  '재현',
  '혜진',
  '미영',
  '성호',
  '동욱',
  '보람',
  '슬기',
  '나연',
  '태희',
  '용준',
  '광수',
  '희정',
  '정아',
  '현정',
  '종민',
  '세영',
  '아름',
  '진영',
  '명수',
];

const BABY_NAMES = [
  '하준',
  '서아',
  '이안',
  '로운',
  '시아',
  '도아',
  '윤슬',
  '하온',
  '라온',
  '이준',
  '아린',
  '서우',
  '유하',
  '지안',
  '하율',
  '리아',
  '은호',
  '해온',
  '다온',
  '이현',
  '도하',
  '채아',
  '시온',
  '서하',
  '윤호',
  '아윤',
  '태오',
  '나은',
  '주아',
  '준하',
  '예나',
  '건호',
  '소이',
  '로아',
  '유준',
  '은채',
  '하람',
  '시호',
  '연아',
  '지율',
];

const CONCEPT_PRESETS = [
  ['한복 클래식', ['상차림 테이블', '떡 모형', '꽃 장식', '한복 소품', '돌잡이 세트'], 280_000],
  ['모던 화이트', ['화이트 테이블', '케이크 모형', 'LED 조명', '이니셜 가랜드'], 310_000],
  ['플라워 가든', ['생화 장식', '우드 테이블', '액자 세트', '플라워 아치'], 390_000],
  ['빈티지 우드', ['원목 테이블', '라탄 바구니', '드라이플라워', '빈티지 액자'], 330_000],
  ['파스텔 드림', ['파스텔 풍선', '구름 소품', '케이크 모형', '이름 배너'], 300_000],
  ['궁중 전통 상차림', ['교자상', '고임 떡 모형', '청사초롱', '병풍', '돌잡이 세트'], 450_000],
  [
    '미니멀 베이지',
    ['베이지 린넨 테이블보', '도자기 소품', '캔들 조명', '이름 각인 우드판'],
    290_000,
  ],
  ['숲속 피크닉', ['피크닉 매트', '동물 인형', '이끼 장식', '우드 트레이'], 340_000],
  [
    '골드 럭셔리',
    ['골드 테이블', '샴페인 타워 모형', '골드 풍선', '대형 액자', '플라워 센터피스'],
    520_000,
  ],
  ['달토끼 동화', ['달 조명', '토끼 인형', '별 가랜드', '케이크 모형'], 320_000],
  ['블루 오션', ['블루 테이블보', '조개 소품', '파도 패브릭', '등대 조명'], 350_000],
  ['라탄 내추럴', ['라탄 의자', '라탄 트레이', '팜파스 장식', '원목 이름판'], 360_000],
  ['해님 달님 한상', ['해·달 병풍', '전통 다과 모형', '색동 리본', '돌잡이 세트'], 410_000],
];

const EXTRA_COMPONENTS = [
  '포토 테이블 추가',
  '대형 이름 배너',
  '생화 꽃다발',
  '풍선 아치',
  '아기 의자 커버',
  '떡 케이크 실물',
  '가족사진 액자',
  '돌잡이 용품 추가',
  '답례품 진열대',
  '조명 추가',
];

const EVENT_TIMES = [
  [11, 0],
  [11, 30],
  [12, 0],
  [12, 30],
  [13, 0],
  [17, 30],
  [18, 0],
];

const HOME_AREAS = [
  '서울 마포구 망원동',
  '서울 송파구 잠실동',
  '서울 강서구 마곡동',
  '서울 노원구 중계동',
  '서울 은평구 진관동',
  '서울 양천구 목동',
  '서울 성동구 옥수동',
  '경기 성남시 분당구 정자동',
  '경기 수원시 영통구 광교동',
  '경기 고양시 일산동구 장항동',
  '경기 용인시 수지구 동천동',
  '경기 하남시 미사동',
  '경기 화성시 동탄동',
  '인천 연수구 송도동',
  '경기 김포시 운양동',
];
const VENUE_NAMES = [
  '소담채',
  '온새미로',
  '다미담',
  '가온당',
  '청연재',
  '미림원',
  '담소정',
  '한올',
];
const VENUE_KINDS = ['한정식', '레스토랑', '파티룸', '연회장'];
const VENUE_BRANCHES = [
  '분당점',
  '판교점',
  '잠실점',
  '일산점',
  '광교점',
  '마곡점',
  '송도점',
  '목동점',
];
const VENUE_ROOMS = ['2층 별실', '단독 룸 A', '가든홀', '3층 연회실', '프라이빗룸', '창가 룸'];

const RESERVATION_REQUESTS = [
  '아기가 낮잠을 자야 해서 설치는 조용히 부탁드려요.',
  '할머니 칠순과 겹쳐 상 옆에 작은 케이크 자리를 비워 주세요.',
  '엘리베이터가 없는 3층이라 짐이 많으면 미리 알려 주세요.',
  '한복 색이 연분홍이라 꽃 장식은 같은 톤으로 맞춰 주세요.',
  '주차는 건물 뒤편 지정 자리에 하시면 돼요.',
  '사진 촬영 동선 때문에 상을 창가 쪽에 놓고 싶어요.',
  '아기 이름 배너 글씨는 한글로 해 주세요.',
  '행사 끝나고 바로 철수 부탁드립니다.',
  '알레르기가 있어 생화 대신 조화로 부탁드려요.',
  '돌잡이 용품에 청진기와 마이크를 꼭 넣어 주세요.',
  '양가 부모님 자리 뒤로 가족사진 액자를 놓아 주세요.',
  '설치 시간은 행사 1시간 30분 전이면 좋겠어요.',
];

const INQUIRY_FOLLOW_UPS = [
  '예약금 계좌 안내드리고 입금 확인했어요.',
  '스냅 촬영 추가가 되는지 문의하셔서 가능하다고 안내했어요.',
  '행사 2시간 전에 도착해 설치하기로 했어요.',
  '건물 주차 등록 방법을 확인해 달라고 하셨어요.',
  '떡 케이크 문구를 "첫 생일 축하해"로 요청하셨어요.',
  '아기 한복 색에 맞춰 꽃 장식 톤을 바꿔 달라는 요청을 받았어요.',
  '돌잡이 용품 구성을 다시 안내했어요.',
  '최종 견적서를 문자로 보내드렸어요.',
  '추가 구성품(포토 테이블) 견적을 물어보셔서 안내했어요.',
  '설치 장소 사진을 받아 상 크기를 확인했어요.',
  '행사 일주일 전 통화로 일정 다시 확인했어요.',
];
const PENDING_FOLLOW_UPS = [
  '견적 안내 문자를 보냈어요. 회신 기다리는 중이에요.',
  '가능한 날짜 두 개를 안내드렸어요.',
  '컨셉 사진 몇 장 더 보내드렸어요.',
  '남편분과 상의 후 연락 주신다고 하셨어요.',
];
// 거절 사유 종류(ADR-0025)와 글. 하나를 통째로 골라 난수 사용 횟수를 그대로 둔다.
const REJECTIONS = [
  {
    category: 'schedule_conflict',
    reason: '희망 날짜에 이미 예약이 차 있어 다른 날짜를 안내했지만 어렵다고 하셨어요.',
  },
  { category: 'location', reason: '출장 가능 지역(서울·경기·인천) 밖이라 진행이 어려워요.' },
  { category: 'price', reason: '예산이 가장 작은 구성보다 낮아 정중히 안내드렸어요.' },
  { category: 'other', reason: '다른 업체로 결정하셨다고 연락 주셨어요.' },
  { category: 'other', reason: '행사 장소에 설치 공간이 없어 진행이 어려워요.' },
  {
    category: 'schedule_conflict',
    reason: '희망 시간이 이른 아침 7시라 설치 인원을 맞출 수 없어요.',
  },
  { category: 'no_response', reason: '연락이 닿지 않아 문의를 마감했어요.' },
];

const GP_AREAS = [
  {
    dong: '성수동',
    gu: '성동구',
    interest: '성수동·서울숲',
    roads: ['연무장길', '성수이로', '아차산로', '서울숲길'],
  },
  {
    dong: '연남동',
    gu: '마포구',
    interest: '연남동·연희동',
    roads: ['동교로', '성미산로', '연희로'],
  },
  { dong: '합정동', gu: '마포구', interest: '합정역 주변', roads: ['독막로', '양화로', '토정로'] },
  {
    dong: '망원동',
    gu: '마포구',
    interest: '망원시장 주변',
    roads: ['망원로', '포은로', '월드컵로'],
  },
  { dong: '상수동', gu: '마포구', interest: '상수·홍대', roads: ['와우산로', '독막로'] },
  { dong: '문래동', gu: '영등포구', interest: '문래창작촌', roads: ['문래로', '도림로', '경인로'] },
  { dong: '을지로3가', gu: '중구', interest: '을지로 골목', roads: ['을지로', '수표로', '충무로'] },
  {
    dong: '익선동',
    gu: '종로구',
    interest: '익선동 한옥거리',
    roads: ['수표로', '돈화문로', '삼일대로'],
  },
  {
    dong: '한남동',
    gu: '용산구',
    interest: '한남동·이태원',
    roads: ['이태원로', '대사관로', '독서당로'],
  },
  {
    dong: '송파동',
    gu: '송파구',
    interest: '송리단길',
    roads: ['백제고분로', '오금로', '석촌호수로'],
  },
  {
    dong: '신사동',
    gu: '강남구',
    interest: '가로수길',
    roads: ['압구정로', '도산대로', '강남대로'],
  },
  {
    dong: '서교동',
    gu: '마포구',
    interest: '홍대입구역 주변',
    roads: ['잔다리로', '어울마당로', '홍익로'],
  },
  { dong: '체부동', gu: '종로구', interest: '서촌', roads: ['자하문로', '필운대로'] },
  { dong: '용산동2가', gu: '용산구', interest: '해방촌', roads: ['신흥로', '소월로'] },
];

const BUSINESSES = [
  '카페',
  '브런치 카페',
  '베이커리',
  '와인바',
  '이자카야',
  '네일숍',
  '필라테스 스튜디오',
  '꽃집',
  '소품숍',
  '의류 쇼룸',
  '디저트 카페',
  '한식 주점',
  '파스타 전문점',
  '수제버거',
  '사진관',
  '독립서점',
  '반찬가게',
  '미용실',
  '요가원',
  '칵테일바',
];
const MEETING_PURPOSES = ['창업', '이전', '2호점', '확장 이전', '신규 오픈', '매장 찾기'];
const BUILDING_NAMES = [
  '다온',
  '하늘',
  '청운',
  '정우',
  '대명',
  '삼호',
  '동신',
  '한빛',
  '늘봄',
  '미래',
  '우성',
  '세림',
  '보람',
  '태광',
  '해든',
  '가람',
  '유림',
  '신영',
  '진흥',
  '금강',
  '동아',
  '수정',
  '은하',
  '새롬',
];
const BUILDING_SUFFIXES = ['빌딩', '타워', '상가', '하우스', '빌라 상가동'];
const LISTING_FLOORS = ['1층', '1층', '1층', '2층', '지하1층', '1~2층', '3층'];
const DESIRED_FLOORS = ['1층', '1층', '1~2층', '2층 이하', '층수 무관', '지하1층~1층'];
const LISTING_FEATURES = [
  '대로변 코너 자리라 간판이 잘 보임',
  '전면 통유리라 채광이 좋음',
  '층고 약 4m',
  '기존 카페 시설(바 테이블·급배수) 그대로 사용 가능',
  '주방 덕트 설치 완료',
  '건물 엘리베이터 있음',
  '주말 유동인구가 많음',
  '테라스 사용 가능',
  '전용 화장실',
  '야간 영업 가능',
  '전기 용량 증설 완료(30kW)',
  '주변 오피스 수요가 많음',
  '골목 안쪽이라 조용한 분위기',
  '창고 공간 별도',
  '임대인 장기 임대 선호',
  '인테리어 철거 완료, 바로 공사 가능',
];
const CUSTOMER_PREFERENCES = [
  '평일 오후 통화를 선호',
  '문자 먼저 남기면 회신',
  '카카오톡으로 사진 받기 원함',
  '주말 현장 방문 가능',
  '오전에는 통화가 어려움',
];
const CUSTOMER_NOTES = [
  '첫 창업이라 절차를 자세히 설명해 드리면 좋음',
  'SNS 운영 경험이 많아 상권 분석 자료를 좋아함',
  '권리금에 민감함',
  '동업자와 함께 결정',
  '인테리어 업체는 이미 정함',
  '대출 상담 진행 중',
  '지인 소개로 연결된 고객',
  '현재 매장 계약 만료 3개월 전',
];
const INFLOW_DETAILS = [
  '지인 소개',
  '블로그 글 보고 연락',
  '사무소 앞 현수막',
  '유튜브 영상',
  '기존 고객 추천',
];
const SITE_OBSERVATIONS = [
  '동선과 채광이 좋고 고객 반응이 좋음',
  '주방 위치가 애매해 공사비를 걱정함',
  '유동인구는 많은데 임대료가 예산보다 높음',
  '주차가 안 돼 아쉬워함',
  '층고와 창이 마음에 든다고 함',
  '골목 안쪽이라 간판 노출을 걱정함',
  '평수가 조금 작다고 느낌',
  '바로 옆 같은 업종 매장이 있어 고민 중',
];
const NEGOTIATIONS = [
  '임대인과 통화해 월세 조정 가능성을 확인',
  '권리금 조정 요청을 전달',
  '렌트프리 1개월 가능 여부를 물어봄',
  '입주일을 한 달 늦출 수 있는지 협의',
  '원상복구 범위를 임대인에게 확인',
  '보증금을 낮추고 월세를 올리는 안을 제안',
];
const STOP_REASONS = [
  '고객 사정으로 창업 시기를 내년 봄으로 미룸',
  '다른 중개사무소를 통해 계약을 진행했다고 함',
  '예산을 다시 짜는 중이라 잠시 보류 요청',
  '가족과 상의 끝에 이번에는 진행하지 않기로 함',
  '희망 상권을 다른 지역으로 바꾸는 것을 고민 중',
  '연락이 2주째 닿지 않아 일단 중단',
];
const RESUME_REASONS = [
  '고객이 다시 연락해 조건을 낮춰 찾아 달라고 요청',
  '대출 승인이 나서 다시 진행',
  '동업자가 합류해 예산이 늘어 다시 진행',
  '원하던 상권에 새 매물이 나와 재개',
];
const CANCEL_REASONS = [
  '임차인 대출 승인이 늦어져 합의 해제',
  '임대인 측 사정으로 계약 철회, 계약금 배액 반환',
  '건축물대장상 용도 문제로 영업 신고가 어려워 해제',
  '임차인 건강 문제로 창업을 미뤄 합의 해제',
  '전 임차인과 권리금 정산이 틀어져 해제',
  '정화조 용량 문제로 업종 허가가 어려워 해제',
];
/** 계약완료 뒤 취소 사유 (ADR-0019) */
const COMPLETED_CANCEL_REASONS = [
  '입주 전 임차인 개업 계획이 무산되어 합의 해지',
  '잔금 뒤 영업 허가가 나지 않아 임대인과 합의 해지',
  '임대인이 건물을 매각하며 새 소유주가 승계를 거부해 해지',
  '입주 직후 누수가 크게 나 임대인과 합의 해지',
];
/** 완료 뒤 취소를 미팅 로그에 남길 때 앞에 붙는 표시 (contracts.service.ts COMPLETED_CANCEL_LOG_PREFIX) */
const COMPLETED_CANCEL_LOG_PREFIX = '[계약완료 뒤 취소] ';
const SPECIAL_TERMS = [
  '원상복구는 입점 당시 상태를 기준으로 한다',
  '간판 설치 위치는 임대인과 협의해 정한다',
  '누수 보수는 임대인이 입주 전까지 마친다',
  '관리비는 월 정액으로 하고 전기·수도는 실비 정산한다',
  '계약 기간 중 임대료 인상은 연 5% 이내로 한다',
  '전 임차인의 시설물은 그대로 인수한다',
  '영업 신고가 되지 않으면 계약을 해제하고 계약금을 돌려준다',
  '주차 1면을 임차인이 쓴다',
];

// ─────────────────────────────── 초이돌상 ───────────────────────────────

/** 예약 묶음: 상태와 행사일 범위(오늘 기준 일수). 합계 200건 */
const RESERVATION_PLAN = [
  { count: 98, from: -180, status: 'completed', to: -2 },
  { count: 12, from: -20, status: 'reserved', to: -1 },
  { count: 15, from: -170, status: 'cancelled', to: -3 },
  { count: 3, from: 0, status: 'reserved', to: 0 },
  { count: 62, from: 1, status: 'reserved', to: 120 },
  { count: 10, from: 2, status: 'cancelled', to: 90 },
];
const PENDING_INQUIRY_COUNT = 50;
const REJECTED_INQUIRY_COUNT = 30;
/** 일정에서 바로 예약한 묶음(ADR-0028). 문의 날짜 = 예약 확정 날짜, 닉네임·첫 기록이 없을 수 있다. */
const DIRECT_RESERVATION_PLAN = [
  { count: 4, from: -40, status: 'completed', to: -5 },
  { count: 6, from: 3, status: 'reserved', to: 60 },
];
/** 일정에서 남긴 거절·예약하지 않은 고객(ADR-0028). 기록 없이 닉네임·사유 글이 비어 있을 수 있다. */
const SCHEDULE_REJECTED_COUNT = 4;
const SCHEDULE_PENDING_COUNT = 4;
const DEFAULT_DEPOSIT_AMOUNT = 50_000;
const REFUND_DEADLINE_DAYS = 7;
const ASSIGNEES = ['choi_gilwoo', 'jo_yura'];

/** 그 시각에 취소하면 규칙상 돌려줄 금액 (refund-policy.ts와 같다, ADR-0012) */
export function defaultRefundAmount(eventAt, depositAmount, cancelledAt) {
  const deadline = addDays(toSeoulDateKey(eventAt), -REFUND_DEADLINE_DAYS);
  return toSeoulDateKey(cancelledAt) <= deadline ? depositAmount : 0;
}

const seoulDateTimeFormatter = new Intl.DateTimeFormat('ko-KR', {
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Seoul',
  year: 'numeric',
});

/** 초이돌상 알림 본문의 시각 모양 (notifications.service.ts formatSeoulDateTime과 같다) */
export function formatSeoulDateTime(date) {
  const parts = Object.fromEntries(
    seoulDateTimeFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}

function buildConcepts(ctx) {
  return CONCEPT_PRESETS.map(([name, components, price], index) => {
    const createdAt = ctx.at(addDays(ctx.today, -260 + index * 8));
    return {
      components,
      createdAt,
      deletedAt: null,
      id: ctx.uuid(),
      name,
      price,
      updatedAt: ctx.past(plusMinutes(createdAt, ctx.rng.int(60, 30 * 24 * 60)), createdAt),
    };
  });
}

function makeEventLocation(rng) {
  if (rng.chance(0.4)) {
    return `자택 (${rng.pick(HOME_AREAS)})`;
  }
  return `${rng.pick(VENUE_KINDS)} ${rng.pick(VENUE_NAMES)} ${rng.pick(VENUE_BRANCHES)} ${rng.pick(VENUE_ROOMS)}`;
}

function firstInquiryContent(rng, { eventKey, babyName, guestCount, location, conceptName }) {
  const month = Number(eventKey.slice(5, 7));
  const day = Number(eventKey.slice(8, 10));
  const templates = [
    `${month}월 ${day}일 ${babyName} 돌잔치 돌상 대여 문의드려요. ${location}에서 가족 ${guestCount}명 정도 모일 예정이에요.`,
    `안녕하세요. ${month}월 ${day}일에 ${location}에서 돌잔치를 하려고 해요. ${conceptName} 컨셉이 되는지, 설치는 얼마나 걸리는지 궁금합니다.`,
    `${conceptName} 컨셉 사진 보고 연락드려요. ${month}/${day} ${location}, 참석 ${guestCount}명이고 스냅 촬영도 같이 알아보고 있어요.`,
    `${babyName} 첫 생일상을 준비하고 있어요. ${month}월 ${day}일 행사인데 ${location}까지 출장 설치가 되나요?`,
    `지인 추천으로 문의드립니다. ${month}월 ${day}일 ${location}, 인원은 ${guestCount}명 정도예요. 가격표를 받아볼 수 있을까요?`,
  ];
  return rng.pick(templates);
}

/** 문의 기록: 첫 기록은 문의 날짜, 나머지는 fromKey ~ toKey 사이. 등록 순으로 정렬한다. */
function buildInquiryRecords(
  ctx,
  { inquiryId, inquiredOn, toKey, count, firstContent, followUps },
) {
  const span = Math.max(0, daysBetween(inquiredOn, toKey));
  const first = { createdAt: ctx.at(inquiredOn, 9, 15), recordedOn: inquiredOn };
  const rest = Array.from({ length: count - 1 }, () => {
    const recordedOn = addDays(inquiredOn, ctx.rng.int(0, span));
    return { createdAt: ctx.at(recordedOn, 9, 21), recordedOn };
  });
  for (const record of rest) {
    if (record.createdAt <= first.createdAt) {
      // 첫 기록 뒤로 옮긴다. 지금이 자정 직후라 옮길 틈이 없으면 첫 기록과 같은 시각에 둔다.
      record.createdAt = latest(
        ctx.past(plusMinutes(first.createdAt, ctx.rng.int(30, 240))),
        first.createdAt,
      );
      record.recordedOn = toSeoulDateKey(record.createdAt);
    }
  }
  rest.sort((a, b) => a.createdAt - b.createdAt);
  const contents = ctx.rng.sample(followUps, rest.length);

  return [first, ...rest].map((record, index) => ({
    content: index === 0 ? firstContent : contents[index - 1],
    createdAt: record.createdAt,
    id: ctx.uuid(),
    inquiryId,
    recordedOn: record.recordedOn,
  }));
}

function reservationAmounts(rng, concept, extraComponents, hasSnap) {
  const extras = extraComponents.length * rng.pick([20_000, 30_000]);
  const snap = hasSnap ? 150_000 : 0;
  return {
    depositAmount: rng.chance(0.8) ? DEFAULT_DEPOSIT_AMOUNT : 100_000,
    totalAmount: concept.price + extras + snap,
  };
}

/** 취소 시각: 예약을 만든 뒤 ~ 행사 전(지난 행사) 또는 지금 전(앞 행사) */
function pickCancelledAt(ctx, { confirmedOn, eventKey, eventAt, createdAt }) {
  const lastKey = minKey(eventKey, ctx.today);
  const key = addDays(confirmedOn, ctx.rng.int(0, Math.max(0, daysBetween(confirmedOn, lastKey))));
  const upper = new Date(Math.min(eventAt.getTime() - HOUR_MS, ctx.now.getTime() - MINUTE_MS));
  const candidate = ctx.at(key, 10, 21);
  const lower = plusMinutes(createdAt, 60);
  if (candidate > upper) {
    return upper > lower ? upper : lower;
  }
  return candidate < lower ? lower : candidate;
}

function finishReservation(ctx, reservation, status, timing) {
  if (status === 'completed') {
    reservation.completedAt = ctx.past(
      new Date(reservation.eventAt.getTime() + ctx.rng.int(3, 30) * HOUR_MS),
      reservation.eventAt,
    );
    reservation.updatedAt = reservation.completedAt;
  }
  if (status === 'cancelled') {
    const cancelledAt = pickCancelledAt(ctx, timing);
    const refundAmount = defaultRefundAmount(
      reservation.eventAt,
      reservation.depositAmount,
      cancelledAt,
    );
    reservation.cancelledAt = cancelledAt;
    reservation.refundAmount = refundAmount;
    reservation.cancelRevenue = reservation.depositAmount - refundAmount;
    reservation.updatedAt = cancelledAt;
  }
}

/** 예약이 있는 문의 하나와 그 예약. 예약 번호는 문의 번호와 같다. */
function buildBookedInquiry(ctx, books, concepts, plan) {
  const { rng, today } = ctx;
  const yesterday = addDays(today, -1);
  const eventKey = addDays(today, rng.int(plan.from, plan.to));
  const [hour, minute] = rng.pick(EVENT_TIMES);
  const eventAt = seoulTime(eventKey, hour, minute);
  let inquiredOn = addDays(eventKey, -rng.int(21, 100));
  if (inquiredOn > yesterday) {
    inquiredOn = addDays(today, -rng.int(1, 20));
  }
  const confirmedOn = minKey(addDays(inquiredOn, rng.int(0, 10)), yesterday, addDays(eventKey, -1));
  const concept = rng.pick(concepts);
  const customerName = books.name();
  const babyName = `${customerName[0]}${rng.pick(BABY_NAMES)}`;
  const guestCount = rng.int(4, 30);
  const eventLocation = makeEventLocation(rng);
  const inquiryId = ctx.uuid();
  const code = ctx.code();
  const records = buildInquiryRecords(ctx, {
    count: rng.int(1, 4),
    firstContent: firstInquiryContent(rng, {
      babyName,
      conceptName: concept.name,
      eventKey,
      guestCount,
      location: eventLocation,
    }),
    followUps: INQUIRY_FOLLOW_UPS,
    inquiredOn,
    inquiryId,
    toKey: minKey(addDays(eventKey, -1), yesterday),
  });
  const createdAt = latest(ctx.at(confirmedOn, 10, 20), plusMinutes(records[0].createdAt, 30));
  const hasSnap = rng.chance(0.45);
  const extraComponents = rng.sample(EXTRA_COMPONENTS, rng.int(1, 3));
  const reservation = {
    assignees: rng.chance(0.3) ? [...ASSIGNEES] : [rng.pick(ASSIGNEES)],
    babyGender: rng.chance(0.5) ? 'boy' : 'girl',
    babyName,
    cancelledAt: null,
    cancelRevenue: null,
    code,
    completedAt: null,
    conceptId: concept.id,
    confirmedOn,
    createdAt,
    customerName,
    customerPhone: books.phone(),
    eventAt,
    eventLocation,
    extraComponents,
    guestCount,
    hasSnap,
    id: ctx.uuid(),
    inquiryId,
    refundAmount: null,
    requests: rng.sample(RESERVATION_REQUESTS, rng.int(1, 2)).join(' '),
    status: plan.status,
    updatedAt: createdAt,
    ...reservationAmounts(rng, concept, extraComponents, hasSnap),
  };
  finishReservation(ctx, reservation, plan.status, { confirmedOn, createdAt, eventAt, eventKey });

  const desiredConcept = rng.chance(0.8) ? concept : rng.pick(concepts);
  const inquiry = {
    code,
    createdAt: records[0].createdAt,
    deletedAt: null,
    desiredConceptId: desiredConcept.id,
    desiredReservationAt: rng.chance(0.75)
      ? eventAt
      : seoulTime(addDays(eventKey, rng.int(-14, 14)), hour, minute),
    id: inquiryId,
    inquiredOn,
    // 아이 이름(성 뺀 부분)으로 만든다. 난수를 더 쓰지 않아 다른 시드 값이 그대로다.
    kakaoNickname: `${babyName.slice(1)}맘`,
    location: eventLocation,
    rejectionCategory: null,
    rejectionReason: null,
    status: plan.status === 'cancelled' ? 'cancelled' : 'confirmed',
    updatedAt: latest(records.at(-1).createdAt, createdAt, reservation.cancelledAt ?? createdAt),
  };

  return { inquiry, records, reservation };
}

/** 예약이 없는 문의(대기·거절) */
function buildOpenInquiry(ctx, concepts, status) {
  const { rng, today } = ctx;
  const inquiredOn =
    status === 'pending' ? addDays(today, -rng.int(0, 25)) : addDays(today, -rng.int(3, 170));
  const desiredKey =
    status === 'pending' ? addDays(today, rng.int(14, 150)) : addDays(inquiredOn, rng.int(20, 80));
  const [hour, minute] = rng.pick(EVENT_TIMES);
  const concept = rng.pick(concepts);
  const location = makeEventLocation(rng);
  const inquiryId = ctx.uuid();
  // 난수를 쓰는 순서는 그대로 둔다(기록 개수 → 아이 이름).
  const count = status === 'pending' ? rng.int(1, 2) : rng.int(1, 3);
  const babyName = rng.pick(BABY_NAMES);
  const records = buildInquiryRecords(ctx, {
    count,
    firstContent: firstInquiryContent(rng, {
      babyName,
      conceptName: concept.name,
      eventKey: desiredKey,
      guestCount: rng.int(4, 30),
      location,
    }),
    followUps: PENDING_FOLLOW_UPS,
    inquiredOn,
    inquiryId,
    toKey: minKey(addDays(inquiredOn, 10), today),
  });
  const lastRecordAt = records.at(-1).createdAt;
  const updatedAt =
    status === 'rejected'
      ? ctx.past(plusMinutes(lastRecordAt, rng.int(60, 48 * 60)), lastRecordAt)
      : lastRecordAt;
  // 전과 같은 순서로 난수를 쓴다(updatedAt → 문의 번호 → 거절 사유).
  const code = ctx.code();
  const rejection = status === 'rejected' ? rng.pick(REJECTIONS) : null;

  return {
    inquiry: {
      code,
      createdAt: records[0].createdAt,
      deletedAt: null,
      desiredConceptId: concept.id,
      desiredReservationAt: seoulTime(desiredKey, hour, minute),
      id: inquiryId,
      inquiredOn,
      kakaoNickname: `${babyName}맘`,
      location,
      rejectionCategory: rejection?.category ?? null,
      rejectionReason: rejection?.reason ?? null,
      status,
      updatedAt,
    },
    records,
  };
}

/**
 * 일정에서 바로 예약한 문의·예약(ADR-0028). 예약은 문의에서 예약과 같게 만들고, 문의는 예약 값을 옮겨 적는다.
 * 짝수 번째는 닉네임이 없고, 3의 배수 번째만 처음 연락 내용(첫 기록, 기록 날짜 = 예약 확정 날짜)이 있다.
 */
function buildDirectReservation(ctx, books, concepts, plan, index) {
  const booked = buildBookedInquiry(ctx, books, concepts, plan);
  const { reservation } = booked;
  const records =
    index % 3 === 0
      ? [
          {
            ...booked.records[0],
            createdAt: reservation.createdAt,
            recordedOn: reservation.confirmedOn,
          },
        ]
      : [];
  const inquiry = {
    ...booked.inquiry,
    createdAt: reservation.createdAt,
    desiredConceptId: reservation.conceptId,
    desiredReservationAt: reservation.eventAt,
    inquiredOn: reservation.confirmedOn,
    kakaoNickname: index % 2 === 0 ? null : booked.inquiry.kakaoNickname,
    location: reservation.eventLocation,
    updatedAt: latest(reservation.createdAt, reservation.cancelledAt ?? reservation.createdAt),
  };

  return { inquiry, records, reservation };
}

/** 일정에서 남긴 거절·예약하지 않은 고객(ADR-0028): 기록 없이, 닉네임·거절 사유 글이 비기도 한다. */
function buildScheduleCustomer(ctx, concepts, status, index) {
  const open = buildOpenInquiry(ctx, concepts, status);
  const createdAt = open.records[0].createdAt;

  return {
    inquiry: {
      ...open.inquiry,
      kakaoNickname: index % 2 === 0 ? null : open.inquiry.kakaoNickname,
      rejectionReason:
        status === 'rejected' && index % 2 === 0 ? null : open.inquiry.rejectionReason,
      updatedAt: createdAt,
    },
    records: [],
  };
}

/** 지난 예약 알림 (notifications.service.ts toOverdueDraft와 같은 모양) */
function reservationNotification(ctx, reservation, { readAt, resolvedAt }) {
  return {
    body: `${formatSeoulDateTime(reservation.eventAt)} 행사가 끝났어요. 업무 완료를 눌러 주세요.`,
    createdAt: reservation.eventAt,
    id: ctx.uuid(),
    kind: 'reservation_overdue',
    linkPath: `/choidolsang/reservations/${reservation.code}`,
    readAt,
    refCode: reservation.code,
    resolvedAt,
    sourceKey: `reservation-overdue:${reservation.id}`,
    title: `「${reservation.customerName} 님 돌상」 업무 완료가 필요해요`,
  };
}

/** 열린 알림 사이 무작위 읽음 시각 (from 이후, until·지금 이전) */
function readBetween(ctx, from, until) {
  const upper = Math.min(until.getTime(), ctx.now.getTime() - MINUTE_MS);
  if (upper <= from.getTime()) {
    return from;
  }
  return new Date(from.getTime() + Math.floor(ctx.rng.next() * (upper - from.getTime())));
}

function buildChoidolsangNotifications(ctx, reservations) {
  const resolvedSince = ctx.now.getTime() - RESOLVED_NOTIFICATION_WINDOW_DAYS * DAY_MS;
  const notifications = [];

  for (const reservation of reservations) {
    if (reservation.status === 'reserved' && reservation.eventAt < ctx.now) {
      // 업무 완료가 필요한 예약: 열린 알림. 절반은 읽음
      const readAt = ctx.rng.chance(0.5)
        ? readBetween(ctx, reservation.eventAt, new Date(reservation.eventAt.getTime() + DAY_MS))
        : null;
      notifications.push(reservationNotification(ctx, reservation, { readAt, resolvedAt: null }));
    } else if (
      reservation.status === 'completed' &&
      reservation.completedAt.getTime() >= resolvedSince
    ) {
      // 최근 업무 완료한 예약: 알림이 떠 있다가 완료 시각에 처리됐다.
      notifications.push(
        reservationNotification(ctx, reservation, {
          readAt: readBetween(ctx, reservation.eventAt, reservation.completedAt),
          resolvedAt: reservation.completedAt,
        }),
      );
    }
  }

  return notifications;
}

function buildChoidolsang(ctx) {
  const books = {
    name: createNameBook(ctx.rng),
    phone: createPhoneBook(ctx.rng, '0100000'),
  };
  const concepts = buildConcepts(ctx);
  const inquiries = [];
  const records = [];
  const reservations = [];

  for (const plan of RESERVATION_PLAN) {
    for (let i = 0; i < plan.count; i += 1) {
      const booked = buildBookedInquiry(ctx, books, concepts, plan);
      inquiries.push(booked.inquiry);
      records.push(...booked.records);
      reservations.push(booked.reservation);
    }
  }
  const openStatuses = [
    ...Array(PENDING_INQUIRY_COUNT).fill('pending'),
    ...Array(REJECTED_INQUIRY_COUNT).fill('rejected'),
  ];
  for (const status of openStatuses) {
    const open = buildOpenInquiry(ctx, concepts, status);
    inquiries.push(open.inquiry);
    records.push(...open.records);
  }
  // 일정에서 바로 남긴 것(ADR-0028)은 뒤에 붙여, 앞의 데이터가 같은 시드에서 그대로 나오게 한다.
  let directIndex = 0;
  for (const plan of DIRECT_RESERVATION_PLAN) {
    for (let i = 0; i < plan.count; i += 1) {
      const direct = buildDirectReservation(ctx, books, concepts, plan, directIndex);
      directIndex += 1;
      inquiries.push(direct.inquiry);
      records.push(...direct.records);
      reservations.push(direct.reservation);
    }
  }
  const scheduleStatuses = [
    ...Array(SCHEDULE_REJECTED_COUNT).fill('rejected'),
    ...Array(SCHEDULE_PENDING_COUNT).fill('pending'),
  ];
  scheduleStatuses.forEach((status, index) => {
    inquiries.push(buildScheduleCustomer(ctx, concepts, status, index).inquiry);
  });

  return {
    'choidolsang.concepts': concepts,
    'choidolsang.inquiries': inquiries,
    'choidolsang.inquiry_records': records,
    'choidolsang.notifications': buildChoidolsangNotifications(ctx, reservations),
    'choidolsang.reservations': reservations,
  };
}

// ─────────────────────────────── 굿플레이스 ───────────────────────────────

/** 미팅 묶음. 합계 220건. 계약 155건(계약중 32, 계약완료 98, 취소 25). 완료 뒤 취소는 COMPLETED_CANCEL_PLAN에 따로 */
const MEETING_PLAN = [
  { count: 30, kind: 'future' },
  { count: 4, kind: 'today' },
  { count: 26, kind: 'open', resumed: 6 },
  { count: 20, kind: 'stopped', twice: 5 },
  { count: 10, kind: 'cancelledOnly', lateCancel: 3 },
  { count: 32, kind: 'contracting', overdue: 11, priorCancel: 5 },
  { count: 98, futureBalance: 4, kind: 'completed', late: 12, priorCancel: 10 },
];
/**
 * 계약완료 뒤 취소한 미팅 (ADR-0019). 기존 시연 행이 바뀌지 않게 위 묶음을 다 만든 뒤 새 고객·매물로 더한다.
 * 앞의 pastBalance건은 잔금일이 지났고(확정수입에서 빠짐), 나머지는 잔금일이 아직이다(예정수입에서 빠짐).
 */
const COMPLETED_CANCEL_PLAN = { count: 4, pastBalance: 3 };
/** 일정만 먼저 잡은 미팅(고객·미팅 이름·첫 미팅 일시만 있음, ADR-0026 9절). 맨 뒤에 새 고객으로 더한다. */
const SCHEDULE_ONLY_COUNT = 3;
/** 미팅 일정 메모 예시 */
const SCHEDULE_MEMOS = [
  '매물 2곳 같이 보기',
  '임대인 미팅 동행',
  '잔금 전 현장 확인',
  '계약서 초안 같이 읽기',
  '주차 확인하러 다시 방문',
];
const CUSTOMER_COUNT = 170;
const FREE_LISTING_COUNT = 80;
const MEETING_HOURS = [10, 11, 13, 14, 15, 16, 17, 19];

/** 미팅 상태 (status-sync.ts deriveMeetingStatus와 같다) */
export function deriveMeetingStatus({ contractStatuses, isStopped }) {
  if (contractStatuses.includes('completed')) {
    return 'contracted';
  }
  if (contractStatuses.includes('contracting')) {
    return 'contracting';
  }
  if (isStopped) {
    return 'stopped';
  }
  return contractStatuses.includes('cancelled') ? 'contract_cancelled' : 'meeting';
}

/** 매물 상태 (status-sync.ts deriveListingStatus와 같다) */
export function deriveListingStatus({ contractStatuses, meetingStatuses }) {
  if (contractStatuses.includes('completed')) {
    return 'contracted';
  }
  if (contractStatuses.includes('contracting')) {
    return 'contracting';
  }
  return meetingStatuses.some((status) => status === 'meeting' || status === 'contract_cancelled')
    ? 'meeting'
    : 'available';
}

function expandMeetingPlan() {
  return MEETING_PLAN.flatMap((plan) =>
    Array.from({ length: plan.count }, (_, index) => ({
      futureBalance:
        index >= (plan.priorCancel ?? 0) &&
        index < (plan.priorCancel ?? 0) + (plan.futureBalance ?? 0),
      kind: plan.kind,
      late: index >= plan.count - (plan.late ?? 0),
      lateCancel: index < (plan.lateCancel ?? 0),
      overdue: index >= plan.count - (plan.overdue ?? 0),
      priorCancel: index < (plan.priorCancel ?? 0),
      resumed: index < (plan.resumed ?? 0),
      twice: index < (plan.twice ?? 0),
    })),
  );
}

/** 앞서 취소된 계약: 본 계약 계약일보다 앞에 맺고 취소했다. */
function priorCancelledContract(ctx, mainContractedOn) {
  const cancelKey = addDays(mainContractedOn, -ctx.rng.int(3, 12));
  const contractedOn = addDays(cancelKey, -ctx.rng.int(1, 6));
  return {
    balanceDueOn: addDays(cancelKey, ctx.rng.int(2, 25)),
    cancelKey,
    contractedOn,
    status: 'cancelled',
  };
}

function completedTimeline(ctx, spec) {
  const { rng, today } = ctx;
  let balanceDueOn;
  if (spec.late) {
    balanceDueOn = addDays(today, -rng.int(3, 22));
  } else if (spec.futureBalance) {
    balanceDueOn = addDays(today, rng.int(3, 25));
  } else {
    balanceDueOn = addDays(today, -rng.int(1, 200));
  }
  let contractedOn = addDays(balanceDueOn, -rng.int(7, 40));
  if (contractedOn > addDays(today, -1)) {
    contractedOn = addDays(today, -rng.int(1, 10));
  }
  return { balanceDueOn, contractedOn, late: spec.late, status: 'completed' };
}

/** 계약완료 뒤 취소: 잔금일에 완료했다가 며칠~몇 주 뒤 계약이 깨졌다. */
function completedCancelTimeline(ctx, spec) {
  const { rng, today } = ctx;
  if (spec.pastBalance) {
    const balanceDueOn = addDays(today, -rng.int(6, 70));
    return {
      balanceDueOn,
      completedBeforeCancel: true,
      contractedOn: addDays(balanceDueOn, -rng.int(7, 40)),
      status: 'cancelled',
    };
  }
  // 잔금일 전에 먼저 완료로 바꿨다가 잔금일 전에 깨졌다.
  return {
    balanceDueOn: addDays(today, rng.int(5, 30)),
    completedBeforeCancel: true,
    contractedOn: addDays(today, -rng.int(10, 30)),
    status: 'cancelled',
  };
}

function contractingTimeline(ctx, spec) {
  const { rng, today } = ctx;
  if (spec.overdue) {
    const contractedOn = addDays(today, -rng.int(10, 50));
    const balanceDueOn = addDays(contractedOn, rng.int(3, daysBetween(contractedOn, today) - 1));
    return { balanceDueOn, contractedOn, status: 'contracting' };
  }
  return {
    balanceDueOn: addDays(today, rng.int(0, 60)),
    contractedOn: addDays(today, -rng.int(0, 40)),
    status: 'contracting',
  };
}

function cancelledOnlyTimeline(ctx, spec) {
  const { rng, today } = ctx;
  if (spec.lateCancel) {
    // 잔금일이 지나 알림이 뜬 뒤에 취소했다.
    const balanceDueOn = addDays(today, -rng.int(4, 15));
    return {
      balanceDueOn,
      cancelAfterOverdue: true,
      contractedOn: addDays(balanceDueOn, -rng.int(10, 25)),
      status: 'cancelled',
    };
  }
  const contractedOn = addDays(today, -rng.int(8, 140));
  return {
    balanceDueOn: addDays(contractedOn, rng.int(10, 40)),
    cancelKey: addDays(contractedOn, rng.int(1, 7)),
    contractedOn,
    status: 'cancelled',
  };
}

/** 계약이 있는 미팅의 계약 일정. 본 계약에서 거꾸로 날짜를 정한다. */
function contractTimelines(ctx, spec) {
  if (spec.kind === 'cancelledOnly') {
    return [cancelledOnlyTimeline(ctx, spec)];
  }
  if (spec.kind === 'completedCancelled') {
    return [completedCancelTimeline(ctx, spec)];
  }
  const main =
    spec.kind === 'completed' ? completedTimeline(ctx, spec) : contractingTimeline(ctx, spec);
  return spec.priorCancel ? [priorCancelledContract(ctx, main.contractedOn), main] : [main];
}

/** 미팅 일시와 중단·재개 일정 */
function meetingTimeline(ctx, spec, contracts) {
  const { rng, today } = ctx;
  if (contracts.length > 0) {
    return { meetKey: addDays(contracts[0].contractedOn, -rng.int(2, 25)), stops: [] };
  }
  if (spec.kind === 'future') {
    return { meetKey: addDays(today, rng.int(1, 60)), stops: [] };
  }
  if (spec.kind === 'today') {
    return { meetKey: today, stops: [] };
  }
  if (spec.kind === 'open') {
    const meetKey = addDays(today, -(spec.resumed ? rng.int(15, 45) : rng.int(1, 45)));
    if (!spec.resumed) {
      return { meetKey, stops: [] };
    }
    const stop = addDays(meetKey, rng.int(2, 6));
    return {
      meetKey,
      stops: [
        { key: stop, kind: 'stopped' },
        { key: addDays(stop, rng.int(2, 7)), kind: 'resumed' },
      ],
    };
  }
  // 진행중단
  if (spec.twice) {
    const meetKey = addDays(today, -rng.int(50, 200));
    const stop1 = addDays(meetKey, rng.int(2, 10));
    const resume = addDays(stop1, rng.int(3, 20));
    return {
      meetKey,
      stops: [
        { key: stop1, kind: 'stopped' },
        { key: resume, kind: 'resumed' },
        { key: addDays(resume, rng.int(2, 15)), kind: 'stopped' },
      ],
    };
  }
  const meetKey = addDays(today, -rng.int(12, 200));
  return { meetKey, stops: [{ key: addDays(meetKey, rng.int(2, 10)), kind: 'stopped' }] };
}

function makeCustomerMemo(rng, business, area) {
  return `${area.interest}에서 ${business} 자리를 찾는 중. ${rng.pick(CUSTOMER_PREFERENCES)}. ${rng.pick(CUSTOMER_NOTES)}.`;
}

function buildListing(ctx, books, area, createdAt) {
  const { rng } = ctx;
  const rent = rng.int(10, 80) * 10;
  const listing = {
    address: books.address(area),
    areaM2: (rng.int(3300, 20_000) / 100).toFixed(2),
    clientName: books.name(),
    clientPhone: books.clientPhone(),
    code: ctx.code(),
    createdAt,
    deposit: rng.int(2, 20) * 500,
    features: `${rng.sample(LISTING_FEATURES, 3).join(', ')}. 지하철역 도보 ${rng.int(2, 12)}분.`,
    floor: rng.pick(LISTING_FLOORS),
    hasParking: rng.chance(0.4),
    id: ctx.uuid(),
    name: books.listingName(area),
    premium: rng.int(0, 16) * 500,
    rent,
    restroomCount: rng.int(1, 3),
    status: 'available',
    updatedAt: createdAt,
  };
  books.areaOf.set(listing, area);
  return listing;
}

function createGoodplaceBooks(ctx) {
  const { rng } = ctx;
  return {
    address: unique(
      (area) =>
        `서울 ${area.gu} ${rng.pick(area.roads)}${rng.chance(0.5) ? ` ${rng.int(1, 30)}길` : ''} ${rng.int(1, 180)}`,
    ),
    clientPhone: createPhoneBook(rng, '0100002'),
    customerPhone: createPhoneBook(rng, '0100001'),
    landlordPhone: createPhoneBook(rng, '0100003'),
    listingName: unique(
      (area) =>
        `${area.dong} ${rng.pick(BUILDING_NAMES)}${rng.pick(BUILDING_SUFFIXES)} ${rng.pick(['1층', '코너', '2층', '안쪽', '전면'])}`,
    ),
    areaOf: new Map(),
    name: createNameBook(rng),
  };
}

/** 미팅 매물로 고를 빈 매물. 같은 상권을 먼저 고르고, 미팅보다 늦게 등록된 매물은 등록일을 당긴다. */
function pickFreeListings(ctx, books, area, count, before, exclude) {
  const free = books.freeListings.filter((listing) => !exclude.has(listing));
  const sameArea = free.filter((listing) => books.areaOf.get(listing) === area);
  const others = free.filter((listing) => books.areaOf.get(listing) !== area);
  const chosen = [...ctx.rng.shuffle(sameArea), ...ctx.rng.shuffle(others)].slice(0, count);
  for (const listing of chosen) {
    if (listing.createdAt >= before) {
      listing.createdAt = new Date(before.getTime() - ctx.rng.int(2, 30) * DAY_MS);
      listing.updatedAt = listing.createdAt;
    }
  }
  return chosen;
}

function meetingFields(ctx, area, business) {
  const { rng } = ctx;
  const inflowSource = rng.pick(['naver_land', 'naver_land', 'instagram', 'other']);
  const pyeongMin = rng.int(8, 30);
  return {
    desiredBusiness: business,
    desiredFloor: rng.pick(DESIRED_FLOORS),
    desiredPyeongMax: (pyeongMin + rng.int(5, 20)).toFixed(2),
    desiredPyeongMin: pyeongMin.toFixed(2),
    desiredRent: rng.int(10, 60) * 10,
    inflowSource,
    // 앱은 유입 경로가 기타일 때만 직접 입력값을 저장한다(meetings.service.ts toFieldData).
    inflowSourceDetail: inflowSource === 'other' ? rng.pick(INFLOW_DETAILS) : null,
    interestArea: area.interest,
    maxDeposit: rng.int(4, 24) * 500,
    maxPremium: rng.int(0, 16) * 500,
    title: `${area.dong} ${business} ${rng.pick(MEETING_PURPOSES)}`,
  };
}

function meetingCreatedAt(ctx, meetKey) {
  const { rng, today } = ctx;
  if (meetKey > today) {
    return ctx.at(addDays(today, -rng.int(0, 10)));
  }
  return ctx.at(addDays(meetKey, -rng.int(1, 7)));
}

function contractAmounts(ctx, listing) {
  const { rng } = ctx;
  const deposit = Math.max(500, listing.deposit - rng.pick([0, 0, 500]));
  const rent = Math.max(10, listing.rent - rng.int(0, 3) * 10);
  const premium = Math.max(
    0,
    Math.round((listing.premium * (1 - rng.int(0, 20) / 100)) / 100) * 100,
  );
  const downPayment = Math.max(100, Math.round(deposit / 1000) * 100);
  return {
    balance: deposit - downPayment,
    commission: Math.max(30, Math.round((deposit + rent * 100) * 0.009)),
    deposit,
    downPayment,
    premium,
    rent,
  };
}

function addYearsKey(key, years) {
  const date = new Date(`${key}T00:00:00.000Z`);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return addDays(date.toISOString().slice(0, 10), -1);
}

/** 계약 행. 취소·완료 시각은 앱이 버튼을 누를 때 채우는 값과 같은 뜻이다. */
function buildContract(ctx, books, meeting, listing, timeline) {
  const { rng } = ctx;
  const createdAt = ctx.past(
    latest(ctx.at(timeline.contractedOn, 10, 19), plusMinutes(meeting.createdAt, 60)),
  );
  const leaseStartOn = addDays(timeline.balanceDueOn, rng.int(0, 14));
  const sameLandlord = rng.chance(0.75);
  const contract = {
    cancelledAt: null,
    cancelReason: null,
    completedAt: null,
    contractedOn: timeline.contractedOn,
    createdAt,
    id: ctx.uuid(),
    isMyClient: rng.chance(0.7),
    isMyListing: rng.chance(0.6),
    landlordName: sameLandlord ? listing.clientName : books.name(),
    landlordPhone: sameLandlord ? listing.clientPhone : books.landlordPhone(),
    leaseEndOn: addYearsKey(leaseStartOn, rng.pick([2, 2, 3, 5])),
    leaseStartOn,
    listingId: listing.id,
    meetingId: meeting.id,
    specialTerms: `${rng.sample(SPECIAL_TERMS, rng.int(2, 3)).join('. ')}.`,
    status: timeline.status,
    balanceDueOn: timeline.balanceDueOn,
    ...contractAmounts(ctx, listing),
  };
  finishContract(ctx, contract, timeline);
  contract.updatedAt = contract.completedAt ?? contract.cancelledAt ?? createdAt;
  return contract;
}

/** 계약완료 시각: 잔금일 전 완료, 잔금일이 지나 알림 뒤 완료, 잔금일 당일 완료 중 하나 */
function pickCompletedAt(ctx, contract, timeline) {
  const { rng } = ctx;
  let at;
  if (timeline.balanceDueOn > ctx.today) {
    at = ctx.at(minKey(addDays(timeline.contractedOn, rng.int(1, 3)), ctx.today), 10, 19);
  } else if (timeline.late || rng.chance(0.15)) {
    at = new Date(contractOverdueSince(timeline.balanceDueOn).getTime() + rng.int(2, 96) * HOUR_MS);
  } else {
    at = ctx.at(timeline.balanceDueOn, 11, 18);
  }
  return ctx.past(at, contract.createdAt);
}

function finishContract(ctx, contract, timeline) {
  const { rng } = ctx;
  const overdueSince = contractOverdueSince(timeline.balanceDueOn);
  if (timeline.completedBeforeCancel) {
    // 계약완료 뒤 취소: completedAt은 남기고 cancelledAt·cancelReason을 채운다(ADR-0019).
    contract.completedAt = pickCompletedAt(ctx, contract, timeline);
    const cancelKey = minKey(
      addDays(toSeoulDateKey(contract.completedAt), rng.int(2, 30)),
      ctx.today,
    );
    contract.cancelledAt = ctx.past(ctx.at(cancelKey, 10, 20), contract.completedAt);
    contract.cancelReason = rng.pick(COMPLETED_CANCEL_REASONS);
    return;
  }
  if (timeline.status === 'cancelled') {
    const at = timeline.cancelAfterOverdue
      ? new Date(overdueSince.getTime() + rng.int(6, 72) * HOUR_MS)
      : ctx.at(timeline.cancelKey, 10, 20);
    contract.cancelledAt = ctx.past(at, contract.createdAt);
    contract.cancelReason = rng.pick(CANCEL_REASONS);
  }
  if (timeline.status === 'completed') {
    contract.completedAt = pickCompletedAt(ctx, contract, timeline);
  }
}

/** 만원 단위 금액을 읽기 좋게 (예: 12500 → 1억 2500만원) */
export function formatManwon(amount) {
  const eok = Math.floor(amount / 10_000);
  const rest = amount % 10_000;
  if (eok === 0) {
    return `${rest}만원`;
  }
  return rest === 0 ? `${eok}억원` : `${eok}억 ${rest}만원`;
}

function noteRecord(ctx, meeting, { createdAt, content, listingId, kind = 'note', recordedOn }) {
  return {
    content,
    createdAt,
    id: ctx.uuid(),
    kind,
    listingId,
    meetingId: meeting.id,
    recordedOn: recordedOn ?? toSeoulDateKey(createdAt),
    updatedAt: createdAt,
  };
}

function siteNote(rng, listing, meeting) {
  const templates = [
    () => `${listing.name} 현장 방문. ${rng.pick(SITE_OBSERVATIONS)}.`,
    () => `${listing.name} 관련 ${rng.pick(NEGOTIATIONS)}.`,
    () =>
      `전화 상담. 희망 조건 다시 확인(${Number(meeting.desiredPyeongMin)}평 이상, 월 ${formatManwon(meeting.desiredRent)} 안팎). ${listing.name} 자료 전달.`,
  ];
  return rng.pick(templates)();
}

/** 계약취소 미팅 로그 내용. 완료 뒤 취소면 앞에 표시를 붙인다(contracts.service.ts cancel). */
function cancelRecordContent(contract) {
  return contract.completedAt
    ? `${COMPLETED_CANCEL_LOG_PREFIX}${contract.cancelReason}`
    : contract.cancelReason;
}

/** 미팅 기록: 첫 미팅, 중간 기록, 중단·재개, 계약취소, 계약·잔금 기록. 모두 미팅 매물을 관련 매물로 단다. */
function buildMeetingRecords(ctx, meeting, { listings, contracts, stops, lastKey }) {
  const { rng } = ctx;
  const main = listings[0];
  const records = [
    noteRecord(ctx, meeting, {
      content: `첫 미팅. ${meeting.title} 상담. 예산은 보증금 ${formatManwon(meeting.maxDeposit)}, 권리금 ${meeting.maxPremium === 0 ? '없는 자리 희망' : `${formatManwon(meeting.maxPremium)}까지 가능`}. ${main.name}부터 보기로 함.`,
      createdAt: meeting.createdAt,
      listingId: main.id,
      recordedOn: toSeoulDateKey(meeting.meetAt),
    }),
  ];
  const meetKey = toSeoulDateKey(meeting.meetAt);
  const noteCount = meetKey >= ctx.today ? 0 : rng.int(1, 3);
  const noteSpan = Math.max(0, daysBetween(meetKey, lastKey));
  for (let i = 0; i < noteCount; i += 1) {
    const listing = rng.pick(listings);
    const createdAt = ctx.past(
      latest(
        ctx.at(addDays(meetKey, rng.int(0, noteSpan)), 9, 20),
        plusMinutes(meeting.meetAt, 30),
      ),
    );
    records.push(
      noteRecord(ctx, meeting, {
        content: siteNote(rng, listing, meeting),
        createdAt,
        listingId: listing.id,
      }),
    );
  }
  for (const stop of stops) {
    records.push(
      noteRecord(ctx, meeting, {
        content: rng.pick(stop.kind === 'stopped' ? STOP_REASONS : RESUME_REASONS),
        createdAt: stop.at,
        kind: stop.kind,
        listingId: rng.pick(listings).id,
      }),
    );
  }
  for (const contract of contracts) {
    const listing = listings.find((item) => item.id === contract.listingId);
    records.push(
      noteRecord(ctx, meeting, {
        content: `${listing.name} 계약서 작성. 계약금 ${formatManwon(contract.downPayment)} 입금 확인, 잔금 ${formatManwon(contract.balance)}은 ${contract.balanceDueOn.replaceAll('-', '.')}에 받기로 함.`,
        createdAt: plusMinutes(contract.createdAt, 5),
        listingId: listing.id,
      }),
    );
    if (contract.cancelledAt) {
      // 계약취소 사유는 미팅 로그에도 남는다(contracts.service.ts cancel).
      records.push(
        noteRecord(ctx, meeting, {
          content: cancelRecordContent(contract),
          createdAt: contract.cancelledAt,
          kind: 'contract_cancelled',
          listingId: listing.id,
        }),
      );
    }
    if (contract.completedAt) {
      records.push(
        noteRecord(ctx, meeting, {
          content: `잔금 ${formatManwon(contract.balance)} 수령, 열쇠 인계 완료. 입주일 ${contract.leaseStartOn.replaceAll('-', '.')}.`,
          createdAt: contract.completedAt,
          listingId: listing.id,
        }),
      );
    }
  }
  for (const record of records) {
    if (record.createdAt > ctx.now) {
      record.createdAt = ctx.past(record.createdAt);
      record.updatedAt = record.createdAt;
    }
  }
  return records.sort(
    (a, b) => a.recordedOn.localeCompare(b.recordedOn) || a.createdAt - b.createdAt,
  );
}

function stopEvents(ctx, stops, after) {
  let previous = after;
  return stops.map((stop) => {
    const at = ctx.past(
      latest(ctx.at(minKey(stop.key, ctx.today), 9, 20), plusMinutes(previous, 60)),
      previous,
    );
    previous = at;
    return { at, kind: stop.kind };
  });
}

/** 미팅 하나와 그 매물·계약·기록 */
function buildMeetingCase(ctx, books, spec, customer, pools) {
  const { rng } = ctx;
  const area = rng.pick(GP_AREAS);
  const business = rng.pick(BUSINESSES);
  const timelines = ['cancelledOnly', 'contracting', 'completed', 'completedCancelled'].includes(
    spec.kind,
  )
    ? contractTimelines(ctx, spec)
    : [];
  const timeline = meetingTimeline(ctx, spec, timelines);
  const meetAt = seoulTime(timeline.meetKey, rng.pick(MEETING_HOURS), rng.pick([0, 30]));
  const fields = meetingFields(ctx, area, business);
  const meeting = {
    code: ctx.code(),
    createdAt: meetingCreatedAt(ctx, timeline.meetKey),
    customerId: customer.id,
    id: ctx.uuid(),
    meetAt,
    stoppedAt: null,
    ...fields,
  };

  // 매물: 진행 중·완료(완료 뒤 취소 포함) 계약 매물은 이 미팅 전용으로 새로 등록,
  // 취소 계약 매물과 나머지는 빈 매물에서 고른다.
  const activeTimeline = timelines.find(
    (item) => item.status !== 'cancelled' || item.completedBeforeCancel,
  );
  const cancelledTimelines = timelines.filter(
    (item) => item.status === 'cancelled' && !item.completedBeforeCancel,
  );
  const listings = [];
  if (activeTimeline) {
    const created = new Date(meeting.createdAt.getTime() - rng.int(3, 60) * DAY_MS);
    const listing = buildListing(ctx, books, area, created);
    pools.contractListings.push(listing);
    listings.push(listing);
  }
  const cancelListings = pickFreeListings(
    ctx,
    books,
    area,
    cancelledTimelines.length,
    meeting.createdAt,
    pools.usedForCancel,
  );
  for (const listing of cancelListings) {
    pools.usedForCancel.add(listing);
  }
  listings.push(...cancelListings);
  // 완료 뒤 취소 미팅은 기존 빈 매물 행을 바꾸지 않게 다른 매물을 더하지 않는다.
  let extraCount = 0;
  if (spec.kind !== 'completedCancelled') {
    extraCount = activeTimeline || cancelledTimelines.length ? rng.int(0, 2) : rng.int(1, 3);
  }
  listings.push(
    ...pickFreeListings(ctx, books, area, extraCount, meeting.createdAt, new Set(listings)),
  );

  const links = listings.map((listing) => ({
    createdAt: ctx.past(plusMinutes(meeting.createdAt, rng.int(10, 600)), meeting.createdAt),
    listingId: listing.id,
    meetingId: meeting.id,
  }));

  const contracts = [
    ...cancelledTimelines.map((item, index) =>
      buildContract(ctx, books, meeting, cancelListings[index], item),
    ),
    ...(activeTimeline ? [buildContract(ctx, books, meeting, listings[0], activeTimeline)] : []),
  ];
  const stops = stopEvents(ctx, timeline.stops, latest(meeting.createdAt, meetAt));
  const lastStop = stops.at(-1);
  if (lastStop?.kind === 'stopped') {
    meeting.stoppedAt = lastStop.at;
  }
  meeting.status = deriveMeetingStatus({
    contractStatuses: contracts.map((contract) => contract.status),
    isStopped: meeting.stoppedAt !== null,
  });
  const firstContractKey = contracts[0]?.contractedOn;
  const lastKey = minKey(
    firstContractKey ?? ctx.today,
    stops[0] ? toSeoulDateKey(stops[0].at) : ctx.today,
    ctx.today,
  );
  const records = buildMeetingRecords(ctx, meeting, { contracts, lastKey, listings, stops });
  meeting.updatedAt = ctx.past(
    latest(
      meeting.createdAt,
      ...records.map((record) => record.createdAt),
      ...links.map((link) => link.createdAt),
      ...contracts.map((contract) => contract.updatedAt),
    ),
  );

  return { contracts, links, meeting, records };
}

/** 잔금일이 지난 계약 알림 (notifications.service.ts toContractOverdueDraft와 같은 모양) */
function contractNotification(ctx, contract, listing, meeting, { readAt, resolvedAt }) {
  return {
    body: `잔금일 ${contract.balanceDueOn.replaceAll('-', '.')}이 지났어요. 계약완료나 계약취소를 눌러 주세요.`,
    createdAt: contractOverdueSince(contract.balanceDueOn),
    id: ctx.uuid(),
    kind: 'contract_overdue',
    linkPath: `/goodplace/contracts/${contract.id}`,
    readAt,
    refCode: meeting.code,
    resolvedAt,
    sourceKey: `contract-overdue:${contract.id}`,
    title: `「${listing.name}」 계약 처리가 필요해요`,
  };
}

function buildGoodplaceNotifications(ctx, contracts, listingsById, meetingsById) {
  const resolvedSince = ctx.now.getTime() - RESOLVED_NOTIFICATION_WINDOW_DAYS * DAY_MS;
  const notifications = [];
  for (const contract of contracts) {
    const listing = listingsById.get(contract.listingId);
    const meeting = meetingsById.get(contract.meetingId);
    const since = contractOverdueSince(contract.balanceDueOn);
    const endedAt = contract.completedAt ?? contract.cancelledAt;
    if (contract.status === 'contracting' && contract.balanceDueOn < ctx.today) {
      const readAt = ctx.rng.chance(0.5)
        ? readBetween(ctx, since, new Date(since.getTime() + 2 * DAY_MS))
        : null;
      notifications.push(
        contractNotification(ctx, contract, listing, meeting, { readAt, resolvedAt: null }),
      );
    } else if (endedAt && endedAt >= since && endedAt.getTime() >= resolvedSince) {
      // 잔금일이 지나 알림이 뜬 뒤 계약완료·계약취소로 처리됐다.
      notifications.push(
        contractNotification(ctx, contract, listing, meeting, {
          readAt: readBetween(ctx, since, endedAt),
          resolvedAt: endedAt,
        }),
      );
    }
  }
  return notifications;
}

function syncListingRows(ctx, listings, contracts, links, meetingsById) {
  for (const listing of listings) {
    const own = contracts.filter((contract) => contract.listingId === listing.id);
    const linked = links.filter((link) => link.listingId === listing.id);
    listing.status = deriveListingStatus({
      contractStatuses: own.map((contract) => contract.status),
      meetingStatuses: linked.map((link) => meetingsById.get(link.meetingId).status),
    });
    listing.updatedAt = ctx.past(
      latest(
        listing.createdAt,
        ...linked.map((link) => link.createdAt),
        ...own.map((contract) => contract.updatedAt),
      ),
    );
  }
}

function buildGoodplace(ctx) {
  const { rng } = ctx;
  const books = createGoodplaceBooks(ctx);
  const freeListings = Array.from({ length: FREE_LISTING_COUNT }, () =>
    buildListing(ctx, books, rng.pick(GP_AREAS), ctx.at(addDays(ctx.today, -rng.int(5, 260)))),
  );
  books.freeListings = freeListings;
  const pools = { contractListings: [], usedForCancel: new Set() };
  const customers = Array.from({ length: CUSTOMER_COUNT }, () => ({
    code: ctx.code(),
    id: ctx.uuid(),
    name: books.name(),
    phone: books.customerPhone(),
  }));
  // 고객마다 미팅이 하나 이상 있다. 남는 미팅은 몇몇 고객에게 더 붙인다.
  const specs = rng.shuffle(expandMeetingPlan());
  const owners = [
    ...rng.shuffle(customers),
    ...Array.from({ length: specs.length - customers.length }, () => rng.pick(customers)),
  ];
  const cases = specs.map((spec, index) =>
    buildMeetingCase(ctx, books, spec, owners[index], pools),
  );

  const meetings = cases.map((item) => item.meeting);
  const contracts = cases.flatMap((item) => item.contracts);
  const links = cases.flatMap((item) => item.links);
  const records = cases.flatMap((item) => item.records);
  const listings = [...freeListings, ...pools.contractListings];
  const meetingsById = new Map(meetings.map((meeting) => [meeting.id, meeting]));
  const listingsById = new Map(listings.map((listing) => [listing.id, listing]));
  const notifications = buildGoodplaceNotifications(ctx, contracts, listingsById, meetingsById);
  syncListingRows(ctx, listings, contracts, links, meetingsById);

  finishCustomers(ctx, customers, meetings);
  const extra = buildCompletedCancelCases(ctx, books);
  // 아래 둘은 앞의 행을 다 만든 뒤에 만들어 기존 시연 행이 바뀌지 않는다.
  const scheduleOnly = buildScheduleOnlyCases(ctx, books);
  const allMeetings = [...meetings, ...extra.meetings, ...scheduleOnly.meetings];

  return {
    'goodplace.contracts': [...contracts, ...extra.contracts],
    'goodplace.customers': [...customers, ...extra.customers, ...scheduleOnly.customers],
    'goodplace.listings': [...listings, ...extra.listings],
    'goodplace.meeting_listings': [...links, ...extra.links],
    'goodplace.meeting_records': [...records, ...extra.records],
    'goodplace.meeting_schedules': buildMeetingSchedules(ctx, allMeetings),
    'goodplace.meetings': allMeetings,
    'goodplace.notifications': [...notifications, ...extra.notifications],
  };
}

/**
 * 일정만 먼저 잡은 미팅(ADR-0026 9절): 고객·미팅 이름·첫 미팅 일시만 있고 나머지 항목·미팅 기록·미팅 매물이 없다.
 * 새 고객으로 만들고, 첫 미팅은 오늘 뒤다.
 */
function buildScheduleOnlyCases(ctx, books) {
  const { rng } = ctx;
  const customers = [];
  const meetings = [];

  for (let index = 0; index < SCHEDULE_ONLY_COUNT; index += 1) {
    const customer = newCustomer(ctx, books);
    const area = rng.pick(GP_AREAS);
    const business = rng.pick(BUSINESSES);
    const meetKey = addDays(ctx.today, rng.int(1, 14));
    const createdAt = ctx.past(ctx.at(ctx.today, 9, 20));
    customer.createdAt = new Date(createdAt.getTime() - rng.int(5, 120) * MINUTE_MS);
    customer.memo = `${area.interest} 쪽 문의. 자세한 조건은 첫 미팅에서 듣기로 함.`;
    customer.updatedAt = customer.createdAt;
    customers.push(customer);
    meetings.push({
      code: ctx.code(),
      createdAt,
      customerId: customer.id,
      desiredBusiness: null,
      desiredFloor: null,
      desiredPyeongMax: null,
      desiredPyeongMin: null,
      desiredRent: null,
      id: ctx.uuid(),
      inflowSource: null,
      inflowSourceDetail: null,
      interestArea: null,
      maxDeposit: null,
      maxPremium: null,
      meetAt: seoulTime(meetKey, rng.pick(MEETING_HOURS), rng.pick([0, 30])),
      status: 'meeting',
      stoppedAt: null,
      title: `${area.dong} ${business} 첫 상담`,
      updatedAt: createdAt,
    });
  }

  return { customers, meetings };
}

/**
 * 미팅 일정(ADR-0026). 미팅마다 첫 일정(첫 미팅 일시 = meetings.meetAt)이 있고, 진행 중인 미팅 몇몇에는
 * 지난 두 번째 만남과 다가오는 다음 미팅을 더한다. 더한 일정은 늘 첫 일정보다 뒤라 meetAt이 그대로 가장 이른 시각이다.
 * 진행중단 미팅에는 더하지 않는다(일정을 더할 수 없다).
 */
function buildMeetingSchedules(ctx, meetings) {
  return meetings.flatMap((meeting) => [
    scheduleRow(ctx, meeting, meeting.meetAt, meeting.createdAt, null),
    ...extraSchedules(ctx, meeting),
  ]);
}

function scheduleRow(ctx, meeting, meetAt, createdAt, memo) {
  return { createdAt, id: ctx.uuid(), meetAt, meetingId: meeting.id, memo, updatedAt: createdAt };
}

/** 첫 일정 뒤에 더한 일정: 지난 두 번째 만남과 다가오는 다음 미팅(계약중이면 잔금 전 미팅) */
function extraSchedules(ctx, meeting) {
  if (meeting.status === 'stopped' || meeting.meetAt.getTime() >= ctx.now.getTime()) {
    return [];
  }

  const open = meeting.status === 'meeting' || meeting.status === 'contract_cancelled';
  const second = open ? pastSecondSchedule(ctx, meeting) : null;
  const next = upcomingSchedule(ctx, meeting, open, second?.meetAt ?? meeting.meetAt);

  return [second, next].filter(Boolean);
}

/** 지난 두 번째 만남(지금보다 앞). 없으면 null */
function pastSecondSchedule(ctx, meeting) {
  const { rng } = ctx;

  if (!rng.chance(0.4)) {
    return null;
  }

  const key = addDays(toSeoulDateKey(meeting.meetAt), rng.int(2, 10));
  const meetAt = seoulTime(key, rng.pick(MEETING_HOURS), rng.pick([0, 30]));

  if (meetAt.getTime() >= ctx.now.getTime() - HOUR_MS) {
    return null;
  }

  const createdAt = ctx.past(plusMinutes(meeting.meetAt, rng.int(60, 24 * 60)), meeting.meetAt);
  const memo = rng.chance(0.5) ? rng.pick(SCHEDULE_MEMOS) : null;
  return scheduleRow(ctx, meeting, meetAt, createdAt, memo);
}

/** 다가오는 다음 미팅(오늘 뒤). 없으면 null */
function upcomingSchedule(ctx, meeting, open, previous) {
  const { rng } = ctx;
  const wants = open ? rng.chance(0.35) : meeting.status === 'contracting' && rng.chance(0.2);

  if (!wants) {
    return null;
  }

  const key = addDays(ctx.today, rng.int(1, 21));
  const meetAt = seoulTime(key, rng.pick(MEETING_HOURS), rng.pick([0, 30]));
  const createdAt = ctx.past(plusMinutes(previous, rng.int(60, 3 * 24 * 60)), previous);
  const memo = rng.chance(0.6) ? rng.pick(SCHEDULE_MEMOS) : null;
  return scheduleRow(ctx, meeting, meetAt, createdAt, memo);
}

function newCustomer(ctx, books) {
  return {
    code: ctx.code(),
    id: ctx.uuid(),
    name: books.name(),
    phone: books.customerPhone(),
  };
}

/** 고객 등록 시각·메모: 첫 미팅보다 조금 앞에 등록했다. */
function finishCustomers(ctx, customers, meetings) {
  const { rng } = ctx;
  for (const customer of customers) {
    const own = meetings.filter((meeting) => meeting.customerId === customer.id);
    const firstMeeting = own.reduce((a, b) => (a.createdAt < b.createdAt ? a : b));
    customer.createdAt = new Date(
      firstMeeting.createdAt.getTime() - rng.int(10, 3 * 24 * 60) * MINUTE_MS,
    );
    customer.memo = makeCustomerMemo(
      rng,
      firstMeeting.desiredBusiness,
      GP_AREAS.find((area) => area.interest === firstMeeting.interestArea),
    );
    customer.updatedAt = ctx.past(
      plusMinutes(customer.createdAt, rng.int(0, 20 * 24 * 60)),
      customer.createdAt,
    );
  }
}

/**
 * 계약완료 뒤 취소한 미팅 (ADR-0019). 기존 행을 만든 뒤에 새 고객·새 매물로만 만들어 기존 시연 행이 바뀌지 않는다.
 * 계약은 cancelled이고 completedAt·cancelledAt·cancelReason이 모두 있다. 미팅은 계약취소, 매물은 미팅중이다.
 */
function buildCompletedCancelCases(ctx, books) {
  const pools = { contractListings: [], usedForCancel: new Set() };
  const customers = Array.from({ length: COMPLETED_CANCEL_PLAN.count }, () =>
    newCustomer(ctx, books),
  );
  const cases = customers.map((customer, index) =>
    buildMeetingCase(
      ctx,
      books,
      { kind: 'completedCancelled', pastBalance: index < COMPLETED_CANCEL_PLAN.pastBalance },
      customer,
      pools,
    ),
  );
  const meetings = cases.map((item) => item.meeting);
  const contracts = cases.flatMap((item) => item.contracts);
  const links = cases.flatMap((item) => item.links);
  const listings = pools.contractListings;
  const meetingsById = new Map(meetings.map((meeting) => [meeting.id, meeting]));
  const listingsById = new Map(listings.map((listing) => [listing.id, listing]));
  const notifications = buildGoodplaceNotifications(ctx, contracts, listingsById, meetingsById);
  syncListingRows(ctx, listings, contracts, links, meetingsById);
  finishCustomers(ctx, customers, meetings);

  return {
    contracts,
    customers,
    links,
    listings,
    meetings,
    notifications,
    records: cases.flatMap((item) => item.records),
  };
}

/**
 * 넣을 데이터를 만든다. DB를 건드리지 않는다. 키는 "스키마.테이블", 값은 컬럼 이름을 키로 한 행 목록.
 * @param {{ now?: Date, seed?: number }} [options]
 */
// 예약 지출(ADR-0029): 떡값 금액 후보
const RICE_CAKE_AMOUNTS = [20_000, 30_000, 50_000];

/**
 * 예약 지출(떡값) 줄. 예약 넷 중 하나쯤에 1~2줄을 넣고, 그만큼 최종 결제 금액을 늘린다(최종 결제 금액은 지출 포함).
 * 따로 시드한 난수로 맨 끝에 만들어, 지출 도입 전 데이터가 같은 시드에서 그대로 나오게 한다.
 */
function buildReservationExpenses(ctx, reservations) {
  const expenses = [];
  for (const reservation of reservations) {
    if (!ctx.rng.chance(0.25)) {
      continue;
    }
    const count = ctx.rng.chance(0.2) ? 2 : 1;
    for (let position = 0; position < count; position += 1) {
      const amount = ctx.rng.pick(RICE_CAKE_AMOUNTS);
      reservation.totalAmount += amount;
      expenses.push({
        amount,
        category: 'rice_cake',
        createdAt: reservation.createdAt,
        id: ctx.uuid(),
        position,
        reservationId: reservation.id,
        updatedAt: reservation.createdAt,
      });
    }
  }
  return expenses;
}

export function buildDemoData({ now = new Date(), seed = DEFAULT_SEED } = {}) {
  const ctx = createContext(now, seed);
  const data = { ...buildChoidolsang(ctx), ...buildGoodplace(ctx) };
  data['choidolsang.reservation_expenses'] = buildReservationExpenses(
    createContext(now, seed + 1),
    data['choidolsang.reservations'],
  );
  return data;
}

// ─────────────────────────────── DB 쓰기 ───────────────────────────────

// 매개변수 한도(65535)보다 넉넉히 작게 나눠 넣는다.
const MAX_PARAMS_PER_INSERT = 20_000;

function quoteIdent(name) {
  return `"${name}"`;
}

/** 테이블별 행 수. 테이블 이름은 위 목록에서만 온다. */
export async function countBusinessRows(client) {
  const sql = BUSINESS_TABLES.map(
    (table) =>
      `SELECT '${tableKey(table)}' AS "table", count(*)::int AS "count" FROM ${quoteIdent(table.schema)}.${quoteIdent(table.table)}`,
  ).join(' UNION ALL ');
  const result = await client.query(sql);
  return result.rows;
}

async function insertRows(client, table, rows) {
  const { columns, casts } = table;
  const chunkSize = Math.max(1, Math.floor(MAX_PARAMS_PER_INSERT / columns.length));
  const target = `${quoteIdent(table.schema)}.${quoteIdent(table.table)} (${columns.map(quoteIdent).join(', ')})`;

  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const values = [];
    const tuples = chunk.map((row) => {
      const placeholders = columns.map((column) => {
        if (row[column] === undefined) {
          throw new Error(`Missing ${tableKey(table)}.${column}`);
        }
        values.push(row[column]);
        const cast = casts[column];
        return cast ? `$${values.length}::${cast}` : `$${values.length}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    await client.query(`INSERT INTO ${target} VALUES ${tuples.join(', ')}`, values);
  }
}

/**
 * 업무 테이블이 모두 비어 있으면 시연 데이터를 한 트랜잭션으로 넣는다.
 * 실제 DB 대신 가짜 client를 넣어 시험할 수 있게 의존성을 받는다.
 * @param {{ client: { query: Function }, now?: Date, seed?: number, out?: (line: string) => void }} options
 * @returns {Promise<'seeded' | 'skipped'>}
 */
export async function seedDemo({
  client,
  now = new Date(),
  seed = DEFAULT_SEED,
  out = (line) => process.stdout.write(`${line}\n`),
}) {
  let data;
  try {
    await client.query('BEGIN');
    // 트랜잭션이 끝나면 풀리는 잠금. 동시에 돈 다른 실행은 기다렸다가 아래 확인에서 건너뛴다.
    await client.query('SELECT pg_advisory_xact_lock($1)', [SEED_DEMO_LOCK_KEY]);
    const filled = (await countBusinessRows(client)).filter((row) => row.count > 0);

    if (filled.length > 0) {
      await client.query('ROLLBACK');
      out(
        `Demo seed skipped: business tables already have rows (${filled.map((row) => `${row.table}=${row.count}`).join(', ')}).`,
      );
      return 'skipped';
    }

    data = buildDemoData({ now, seed });
    for (const table of BUSINESS_TABLES) {
      await insertRows(client, table, data[tableKey(table)]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }

  out(`Demo seed inserted (seed ${seed}, Seoul date ${toSeoulDateKey(now)}).`);
  for (const table of BUSINESS_TABLES) {
    out(`  ${tableKey(table)}: ${data[tableKey(table)].length}`);
  }
  return 'seeded';
}

function readSeed(value) {
  if (value === undefined || value.trim() === '') {
    return DEFAULT_SEED;
  }
  const seed = Number(value);
  return Number.isSafeInteger(seed) ? seed : Number.NaN;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    process.stderr.write('DATABASE_URL is not defined.\n');
    return 1;
  }

  const seed = readSeed(process.env.DEMO_SEED);
  if (Number.isNaN(seed)) {
    process.stderr.write('DEMO_SEED must be an integer.\n');
    return 1;
  }

  const pool = new pg.Pool({ connectionString, max: 1 });

  try {
    const client = await pool.connect();

    try {
      await seedDemo({ client, seed });
      return 0;
    } finally {
      client.release();
    }
  } catch (error) {
    // 접속 문자열은 출력하지 않는다. 메시지만 남긴다.
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Demo seed failed: ${message}\n`);
    return 1;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
