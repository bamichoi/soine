// 사용 설명서 글의 모양 (기획 docs/plans/백오피스-사용-설명서.md 4-1·5-3, ADR-0018).
// 글 파일에는 내용만 둔다. 문자열 안의 `백틱`은 화면 글자 태그(버튼·메뉴·칩 이름)로 그려진다.
// 굵게·링크 같은 다른 꾸밈은 문자열 안에 쓰지 않는다.

/** 설명서 글 주소. 서비스 목차(registry.ts)가 이 중 일부를 쓴다. */
export type GuideSlug =
  | 'start'
  | 'flow'
  | 'dashboard'
  | 'schedule'
  | 'listings'
  | 'meetings'
  | 'contracts'
  | 'customers'
  | 'income'
  | 'inquiries'
  | 'reservations'
  | 'concepts'
  | 'sales'
  | 'agent'
  | 'portfolio'
  | 'follow-up'
  | 'notifications'
  | 'accounts'
  | 'glossary'
  | 'faq';

/** 화면 절 종류. 연결 표가 이 값으로 지금 화면의 절을 찾는다. */
export type GuideScreen = 'main' | 'list' | 'detail' | 'form';

/** 이름 + 뜻 한 줄 (주요 항목 뜻, 상태 뜻, 용어) */
export type GuideTerm = { term: string; meaning: string };

/** 자주 하는 작업: 작업 이름 + 번호 단계(한 단계에 한 동작) */
export type GuideTask = { title: string; steps: [string, ...string[]] };

/** 질문과 답 (자주 묻는 질문) */
export type GuideQuestion = { question: string; answer: [string, ...string[]] };

/** 참고 상자(note) / 주의 상자(warning). 주의 상자는 되돌릴 수 없는 일에만 쓴다. */
export type GuideCallout = { tone: 'note' | 'warning'; text: string };

type GuideSectionBody = {
  /** 절 제목 = 소제목. 주소의 #소제목도 여기서 나온다. 한 글 안에서 겹치지 않게 쓴다. */
  title: string;
  /** 소제목 바로 아래 문단 (이 화면에서 하는 일) */
  does?: string[];
  /** 주요 항목 뜻 (점 목록) */
  terms?: GuideTerm[];
  /** 상태 뜻 (짧은 표) */
  states?: GuideTerm[];
  /** 자주 하는 작업 */
  tasks?: GuideTask[];
  /** 자주 묻는 질문 */
  questions?: GuideQuestion[];
  /** 주의할 점 (점 목록) */
  cautions?: string[];
  /** 참고·주의 상자 */
  callouts?: GuideCallout[];
  /** 함께 보기 (같은 서비스 설명서의 다른 글) */
  related?: GuideSlug[];
  /** true면 이 자리에 서비스 메뉴 한눈에 보기 목록을 그린다 (시작하기 글) */
  menuOverview?: boolean;
};

/** 화면에 붙는 절. 이 화면에서 하는 일과 자주 하는 작업이 꼭 있어야 한다. */
export type GuideScreenSection = GuideSectionBody & {
  screen: GuideScreen;
  does: [string, ...string[]];
  tasks: [GuideTask, ...GuideTask[]];
};

/** 화면에 붙지 않는 절 (시작하기·업무 흐름·용어집·자주 묻는 질문) */
export type GuideTopicSection = GuideSectionBody & { screen?: undefined };

export type GuideSection = GuideScreenSection | GuideTopicSection;

/** 글 한 편(또는 공통·서비스로 나뉜 글의 한 부분) */
export type GuideArticlePart = {
  scope: 'common' | 'choidolsang' | 'goodplace';
  /** 글 제목 (예: '미팅') */
  title: string;
  /** 한 줄 소개 = 첫 문단. 메뉴 한눈에 보기에도 쓴다. */
  intro: string;
  sections: [GuideSection, ...GuideSection[]];
  /** 화면과 맞춰 본 날짜 (YYYY-MM-DD) */
  checkedOn: string;
};
