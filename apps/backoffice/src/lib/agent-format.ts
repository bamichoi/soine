// 에이전트·후속 평가 화면의 시각·글자 표시 (docs/design/agent-chat.md 2·11·12절).
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지). 시각은 한국 시간으로 보인다.

const TIME_ZONE = 'Asia/Seoul';

const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: TIME_ZONE,
});
const monthDayFormat = new Intl.DateTimeFormat('ko-KR', {
  day: 'numeric',
  month: 'long',
  timeZone: TIME_ZONE,
});
const dayKeyFormat = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  timeZone: TIME_ZONE,
  year: 'numeric',
});
const shortDateFormat = new Intl.DateTimeFormat('ko-KR', {
  day: 'numeric',
  month: 'numeric',
  timeZone: TIME_ZONE,
});
const fullDateTimeFormat = new Intl.DateTimeFormat('ko-KR', {
  day: 'numeric',
  hour: '2-digit',
  hour12: false,
  minute: '2-digit',
  month: 'numeric',
  timeZone: TIME_ZONE,
  year: 'numeric',
});

function toDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 한국 날짜 기준으로 며칠 전인지(오늘 0, 어제 1) */
function daysAgo(date: Date, now: Date): number {
  const day = (value: Date) => Date.parse(`${dayKeyFormat.format(value)}T00:00:00Z`);
  return Math.round((day(now) - day(date)) / 86_400_000);
}

/** '오후 2:31' */
export function formatTime(value: string | null | undefined): string {
  const date = toDate(value);
  return date ? timeFormat.format(date) : '';
}

/** 대화 목록 시각: 오늘·어제는 '오후 2:31', 그 전은 '11월 27일' */
export function formatListTime(value: string | null | undefined, now = new Date()): string {
  const date = toDate(value);

  if (!date) {
    return '';
  }

  return daysAgo(date, now) <= 1 ? timeFormat.format(date) : monthDayFormat.format(date);
}

/** 대화 머리 시작 시각: '12월 1일 오후 2:31' */
export function formatStartedAt(value: string | null | undefined): string {
  const date = toDate(value);
  return date ? `${monthDayFormat.format(date)} ${timeFormat.format(date)}` : '';
}

/** 후속 평가 목록 날짜: '12. 1.' */
export function formatShortDate(value: string | null | undefined): string {
  const date = toDate(value);
  return date ? shortDateFormat.format(date) : '';
}

/** 후속 평가 상세 일시: '2026. 12. 1. 14:34' */
export function formatDateTime(value: string | null | undefined): string {
  const date = toDate(value);
  return date ? fullDateTimeFormat.format(date) : '';
}

export const CONVERSATION_GROUPS = ['오늘', '어제', '지난 7일', '이전'] as const;
export type ConversationGroup = (typeof CONVERSATION_GROUPS)[number];

/** 대화 목록 묶음 */
export function conversationGroup(value: string | null | undefined, now = new Date()) {
  const date = toDate(value);

  if (!date) {
    return '이전';
  }

  const days = daysAgo(date, now);

  if (days <= 0) {
    return '오늘';
  }

  if (days === 1) {
    return '어제';
  }

  return days <= 7 ? '지난 7일' : '이전';
}

/** 마크다운 → 화면 읽기용 글자(알림 칸). 기호만 걷어 낸다. */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/[>#|]+/g, ' ')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 답 알림 문구: 500자가 넘으면 앞 두 문장 + 안내(명세 12-1) */
export function answerAnnouncement(markdown: string): string {
  const text = markdownToPlainText(markdown);

  if (text.length <= 500) {
    return text;
  }

  const sentences = text.match(/[^.!?。]+[.!?。]+/g) ?? [text.slice(0, 200)];
  return `${sentences
    .slice(0, 2)
    .map((sentence) => sentence.trim())
    .join(' ')} 답이 길어요. 대화 기록에서 읽어 주세요.`;
}
