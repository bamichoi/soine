# 굿플레이스 일정 - 날짜 모달과 미팅 일정 명세

범위: `/goodplace/schedule`(달력 아래 하루 목록을 없애고 날짜 모달로), 미팅 상세의 새 묶음 `미팅 일정`,
미팅 목록 열, 미팅 폼(필수 줄이기)·계약 진행 폼의 `?date=`, 빈 정보 표기, 대시보드 유입 비율 `미입력`.
시안: `goodplace-schedule-modal.html` (1 그날 일정 · 2 무엇을 더할지 · 3 미팅 일정 추가 · 4 새 계약 찾기 · 5 모바일 시트 · 6 미팅 상세 시트·`미팅 일정` · 7 삭제 확인 · 8 새 미팅 폼 · 9 유입 비율).
근거: `docs/issues/굿플레이스-일정-개편.md`, `docs/adr/ADR-0026-굿플레이스-미팅-일정.md`. 이 문서와 다르면 아래 "확정 사항"이 우선이다.
선례: 초이돌상 `choidolsang-schedule-modal.md`, `components/choidolsang-day-dialog.tsx`, `components/month-calendar.tsx`. **같은 틀을 그대로 쓴다.**
따르는 규칙: `goodplace-style-guide.md`. 색은 `globals.css` 토큰만. **왼쪽 색 막대 금지.**

> 확정 사항(사용자·팀장, 2026-12-02)
> - 달력 아래 목록을 없애고, 날짜 칸 → 그날 모달(모바일 시트).
> - [일정 추가] 세 갈래: 새 미팅(폼으로 이동) / 기존 미팅에 일정 추가(모달 안에서 저장) / 새 계약(미팅 찾고 폼으로 이동).
> - 미팅 상세 `미팅 일정` 묶음: 목록·추가·수정·삭제. 삭제는 실제 삭제, 마지막 하나는 못 지움(버튼 꺼짐 + 이유).
> - 미팅 목록 `첫 미팅`·`다음 미팅` 열. 미팅 수정 폼에서 일시 칸을 뺀다.
> - 폼에서 저장하면 일정 화면 그날 모달로 돌아온다.
> - 새 미팅 필수는 고객·제목(미팅 이름)·첫 미팅 일시뿐. 나머지는 선택(3-4). 정보가 비어도 계약할 수 있다.
> - 대시보드 유입 비율에 `미입력` 칸을 둔다(3-6).

## 0. 이 화면이 답하는 질문

- 달력: "이달 어느 날에 미팅·계약·잔금이 있나?"
- 모달: "**이날 누구를 만나고 어떤 계약이 있나, 여기에 일정을 하나 더 넣으려면?**"
- 미팅 상세 `미팅 일정`: "이 손님을 언제 만났고, 다음엔 언제 만나나?"

## 1. 일정 화면 (`goodplace-schedule-calendar.tsx`)

`month-calendar.tsx`(초이돌상)와 **같은 구조로 바꾼다.** 바뀌는 것만 적는다.

- 지운다: `DaySchedule`, `ScheduleRow`, `BADGE_CLASS_NAMES`, `selectedDate`, `activeDate`, 칸의 `aria-pressed`, `GroupHead`·`Notice`·`ROW_CLASS_NAME` import(안 쓰면).
- [오늘]: 이번 달로 이동. **이번 달을 보고 있으면 `disabled`**. 모달은 열지 않는다.
- 칸 바탕 `bg-[var(--brand-soft)]`는 **모달이 열린 날 칸에만**. `chipClassName(item, isOpen)`도 같은 조건(미팅 칩 흰 바탕).
- 칸 버튼: `aria-haspopup="dialog"`, 로빙 tabindex(한 칸만 `tabIndex=0`), 방향키 `←→` 하루 `↑↓` 일주일 `Home/End` 그 주 첫날·끝날, `cellRefs`로 포커스.
  초이돌상 `getKeyTarget`·`handleCellKeyDown`·`tabStopDate`를 그대로 옮긴다.
- 칸 `aria-label`: `12월 5일 (토) 일정 3건` / `12월 9일 (수) 일정 없음` / 끝에 `, 오늘`. 불러오는 중이면 날짜만.
- 범례 문구: `미팅 (미팅 일시)` → **`미팅 (미팅 일정)`**. 나머지 범례·오른쪽 안내(`진행중단 미팅과 취소된 계약은 표시하지 않음`)는 그대로.
- 칩: 미팅 = `14:00 {고객 이름}`(→ 결정 1), 계약·잔금 = `계약 {매물 이름}`/`잔금 {매물 이름}` 그대로. 칩 `key`는 `${kind}-${id}`(미팅 `id`는 이제 일정 id라 겹치지 않음).
- 하루 안 순서: 계약·잔금(시각 없음) 먼저, 미팅은 시각순. `groupByDate` 그대로.
- 주소: `?month=2026-12&day=2026-12-05`. 규칙은 초이돌상 6절과 같다(`buildHref`, `parseDateKey`, `day`만 있으면 `day`의 달, 틀린 `day`는 무시, `router.replace(..., { scroll: false })`).
- 모달: `{openDate ? <GoodplaceDayDialog key={openDate} … /> : null}`. 닫으면 `day`를 지우고 그 날 칸으로 포커스.
- 모달에서 일정을 더하면 달력을 다시 불러온다: `onSaved={() => setReloadKey((k) => k + 1)}`.

## 2. 날짜 모달 (`components/goodplace-day-dialog.tsx`, 새 파일)

`ChoidolsangDayDialog`와 같은 틀.
`<Modal isOpen sheetOnMobile closeOnBackdropClick focusTitleOnOpen widthClassName="w-[min(34rem,calc(100vw-2rem))]">`.

```ts
type GoodplaceDayDialogProps = {
  date: string;          // YYYY-MM-DD
  today: string;         // 한국 기준 오늘
  state: DayScheduleState; // { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; items: GoodplaceScheduleItem[] }
  onRetry: () => void;
  onSaved: () => void;   // 미팅 일정 추가 성공 → 달력 다시 불러오기
  onClose: () => void;
};
type Step = 'day' | 'choose' | 'schedule' | 'contract';
```

단계는 같은 모달 안에서 내용만 바꾼다(모달을 겹치지 않는다). 단계는 주소에 남기지 않는다.

| 단계 | 제목 | 설명(description) | 아래 버튼 |
| --- | --- | --- | --- |
| `day` | `12월 5일 (토)` (`formatDayHeadingFrom(date, today)`) | `일정 3건` / `일정 없음`, 오늘이면 앞에 `오늘 · `. 불러오는 중이면 없음 | `PRIMARY` [＋ 일정 추가] |
| `choose` | `일정 추가` | `12월 5일 (토)에 더할 일정을 골라 주세요.` | `SECONDARY` [이전] |
| `schedule` | `미팅 일정 추가` | `12월 5일 (토)에 다시 만날 미팅을 찾아 주세요.` | [이전] · `PRIMARY` [미팅 일정 추가] |
| `contract` | `새 계약` | `12월 5일 (토)에 계약할 미팅을 찾아 주세요.` | [이전] · `PRIMARY` [이 미팅으로 계약 진행] |

- [이전]: `schedule`·`contract` → `choose`, `choose` → `day`. 이전으로 가면 찾기 입력·결과·시간·메모를 비운다.
- Esc·X·뒤 막: 어느 단계든 모달 전체를 닫는다.
- 모바일 아래 버튼 줄: 하나면 `max-md:flex-1`, 둘이면 `flex gap-2 max-md:w-full max-md:flex-col-reverse` + 각 `max-md:w-full`(초이돌상 그대로).

### 2-1. `day` — 그날 일정

본문 `<div className="min-h-48 pb-6 max-md:min-h-40">` 안에
`<ul aria-label="{제목} 일정" className="-mx-3 flex flex-col gap-0.5 max-md:-mx-2">`.

행 하나 = `Link` 행 전체(초이돌상 행과 같은 모양):
`group flex cursor-pointer items-start gap-3 rounded-xl px-3 py-3 transition hover:bg-[var(--background)] max-md:px-2 ${FOCUS}`

| 칸 | 미팅 | 계약 | 잔금 |
| --- | --- | --- | --- |
| 왼쪽 `w-12 shrink-0 pt-px` | `14:00` `text-[15px] font-extrabold tabular-nums` | `계약` `text-[13px] font-bold text-[var(--success)]` | `잔금` `text-[13px] font-bold text-[var(--warning)]` |
| 첫 줄 `flex min-w-0 items-center gap-2` | 고객 이름 `truncate text-[15px] font-bold` + 순번 태그 `TAG_CLASS_NAME` `첫 미팅`/`2번째 미팅` | 매물 이름 `truncate text-[15px] font-bold` | 같음 |
| 둘째 줄 `block truncate text-[13px] text-[var(--muted)]` | `케이스 {번호} · {미팅 제목}` | `{고객 이름} · 케이스 {번호}` | 같음 |
| 셋째 줄 (메모 있을 때만) | `mt-0.5 line-clamp-2 text-[13px] break-words ${FAINT}` 메모 | - | - |
| 오른쪽 `flex shrink-0 flex-col items-end gap-1` | (없음) | 계약 상태 배지 | `잔금 3,000만원` `text-[13px] font-bold tabular-nums whitespace-nowrap` + 계약 상태 배지 |
| 끝 | `Icon chevron-right size-4 mt-1 text-[var(--muted)] group-hover:translate-x-0.5 max-md:hidden` | 같음 | 같음 |

- 케이스 번호는 `font-mono text-xs ${FAINT}` `translate="no"`.
- 미팅 행은 미팅 상태 배지를 두지 않는다(진행중단은 달력에서 빠지고, 계약 상황은 계약 행이 보여 준다). 순번 태그가 "미팅"임을 글자로 알린다.
- 링크: 미팅 → `/goodplace/meetings/{caseCode}`, 계약·잔금 → `/goodplace/contracts/{id}`.
- 링크 `aria-label`은 두지 않는다(행 안 글자를 그대로 읽는다).
- 순번 문구: `sequence === 1 ? '첫 미팅' : `${sequence}번째 미팅``. 함수 `formatMeetingSequence(sequence)`(`lib/goodplace-format.ts`) — 상세 묶음에서도 쓴다.

상태(초이돌상과 같은 글자, 카드 없이):

| 상태 | 본문 |
| --- | --- |
| 불러오는 중 | `<p className="py-10 text-center text-sm text-[var(--muted)]">불러오고 있습니다.</p>` |
| 없음 | 같은 모양 `이날은 일정이 없습니다.` |
| 실패 | `role="alert"` 가운데 `text-sm text-[var(--error)]` `일정을 불러오지 못했습니다.` + `SMALL` [다시 시도] (`onRetry`) |

[일정 추가]는 세 상태 모두, 지난 날짜에도 보인다(경고 없음).

### 2-2. `choose` — 무엇을 더할지

`<ul className="flex flex-col gap-2">` 세 줄. 줄 모양(셋 같음):
`group flex w-full cursor-pointer items-center gap-3 rounded-xl bg-[var(--background)] px-4 py-3.5 text-left transition hover:bg-[var(--line)]/60 ${FOCUS}`
안: `min-w-0 flex-1` 제목 `block text-[15px] font-bold` + 설명 `block text-[13px] text-[var(--muted)]`, 끝 `Icon chevron-right size-4 text-[var(--muted)] group-hover:translate-x-0.5`.

| 줄 | 제목 | 설명 | 누르면 |
| --- | --- | --- | --- |
| 1 (`Link`) | `새 미팅` | `처음 만나는 손님의 미팅을 만들어요.` | `/goodplace/meetings/new?date=2026-12-05` (페이지 이동으로 모달 닫힘) |
| 2 (`button`) | `미팅 일정 추가` | `진행 중인 미팅에 다음 만남을 잡아요.` | 단계 `schedule` |
| 3 (`button`) | `새 계약` | `미팅에서 계약을 시작해요.` | 단계 `contract` |

### 2-3. 미팅 찾기 (`schedule`·`contract` 공통 위 부분)

초이돌상 `InquirySearch`와 같은 줄 모양.

- `<input data-autofocus aria-label="케이스 번호, 고객 이름 또는 연락처" type="text" autoComplete="off" spellCheck={false} maxLength={50} placeholder="예: 7K3FQ9AM, 홍길동, 0101234" className={INPUT_CLASS_NAME} />`
  + [찾기] `SECONDARY h-11`(빈칸·찾는 중이면 `disabled`). `Enter`(한글 조합 중 제외)도 찾기.
- 아래 `mt-1.5 text-xs ${FAINT}` `케이스 번호, 고객 이름, 연락처로 찾아요.` (`aria-describedby`)
- 결과 자리 `mt-5 min-h-40` `aria-live="polite"`.
- 입력을 바꾸면 결과·고른 미팅·시간·메모를 지운다(요청 번호 `requestIdRef`로 낡은 응답 버림).

찾는 흐름(`lib/goodplace-meeting-search.ts`, 순수 함수 + 단위 테스트. `inquiry-search.ts`와 같은 꼴):

1. 앞뒤 공백 제거. 케이스 번호 정리(`normalizeInquiryCodeInput`과 같은 규칙)가 되면 `getMeeting(code)`. 있으면 그 미팅 하나.
2. 없거나 번호 모양이 아니면: 숫자만 뽑아 3자리 이상이면 `field=phone`(숫자만 넘김), 아니면 `field=customer`로
   `listMeetings({ q, field, size: 10, sort: 'meetAt', order: 'desc' })`.
3. 한 건이면 바로 고른 상태, 여럿이면 목록.

결과 모양:

| 경우 | 보여 줄 것 |
| --- | --- |
| 찾는 중 | 가운데 `찾고 있습니다.` |
| 여러 건 | 위 한 줄 `mb-2 text-[13px] text-[var(--muted)]` `3건을 찾았어요. 미팅을 골라 주세요.` / 10건 넘으면 `{전체}건 중 최근 10건이에요. 케이스 번호로 찾으면 바로 나와요.` + 목록(아래) |
| 한 건(또는 목록에서 고름) | 고른 미팅 카드(아래). 목록에서 골랐으면 카드 위에 [‹ 다른 미팅 고르기](초이돌상 `다른 문의 고르기`와 같은 글자 버튼) |
| 없음 | 가운데 `<strong>‘{입력}’</strong>에 맞는 미팅을 찾지 못했습니다.` 줄바꿈 `케이스 번호나 고객 이름을 다시 확인해 주세요.` |
| 실패 | 가운데 `text-[var(--error)]` `미팅을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.` + `SMALL` [다시 시도] |

**목록 행**(`<ul aria-label="찾은 미팅 목록" className="-mx-3 flex flex-col gap-0.5 max-md:-mx-2">`, 각 `button`):
`group flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[var(--background)] max-md:px-2 ${FOCUS}`
- 첫 줄: 고객 이름 `truncate text-[15px] font-bold` + 케이스 번호 `shrink-0 font-mono text-[12px] ${FAINT}`
- 둘째 줄 `truncate text-[13px] text-[var(--muted)]`: `{미팅 제목} · {연락처}`(`formatPhone`)
- 셋째 줄(다음 미팅 있으면) `text-[13px] ${FAINT} tabular-nums`: `다음 미팅 12월 9일 14:00`
- 오른쪽 미팅 상태 배지 + 화살표(`max-md:hidden`).
- 고를 수 없는 미팅도 **누를 수 있다**(눌러서 카드에서 이유를 본다. 초이돌상과 같음). 흐리게 하지 않는다. 상태 배지 글자로 구분한다.

**고른 미팅 카드** `<article aria-label="고른 미팅" className="rounded-xl bg-[var(--background)] p-4">`
- 윗줄 `flex items-center justify-between`: 케이스 번호 `font-mono text-[13px] ${FAINT}` + 미팅 상태 배지
- `mt-2 line-clamp-2 text-[15px] font-bold break-words` 미팅 제목
- `dl mt-3 grid grid-cols-[72px_minmax(0,1fr)] gap-y-1 text-[13px]` (dt muted, dd `font-semibold tabular-nums`):
  고객 `홍길동`, 연락처 `010-1234-5678`, 첫 미팅 `2026.11.20 14:00`, 다음 미팅 `2026.12.09 14:00` 또는 `EMPTY_VALUE`
- 카드 아래 안내 `mt-3 text-[13px]`(아래 표). 링크 [미팅 보기]는 초이돌상 `LINK_CLASS_NAME` → `/goodplace/meetings/{code}`.

| 단계 | 미팅 상태 | 주 버튼 | 카드 아래 |
| --- | --- | --- | --- |
| `schedule` | 미팅중·계약중·계약완료·계약취소 | 시간 넣으면 켜짐 | 일정 입력칸(2-4) |
| `schedule` | 진행중단 | 꺼짐 | muted `진행중단된 미팅이에요. 미팅을 재개한 뒤 일정을 더해 주세요.` + [미팅 보기] |
| `contract` | 미팅중·계약취소 (정보 미입력이어도) | 켜짐 | 없음 |
| `contract` | 계약중 | 꺼짐 | muted `이미 계약중인 미팅이에요.` + [미팅 보기] |
| `contract` | 계약완료 | 꺼짐 | muted `계약이 끝난 미팅이에요.` + [미팅 보기] |
| `contract` | 진행중단 | 꺼짐 | muted `진행중단된 미팅이에요.` + [미팅 보기] |

`contract`에서 고를 수 있는 조건은 백엔드 `CONTRACTABLE_MEETING_STATUSES`(`meeting`, `contract_cancelled`)와 같게 프론트 상수로 둔다.

### 2-4. `schedule` — 일정 입력과 저장

고를 수 있는 미팅 카드 아래 `mt-5 grid gap-4`:

- 한 줄 `grid grid-cols-2 gap-3`:
  - `날짜` — 라벨 `mb-1.5 block text-[13px] font-semibold text-[var(--muted)]`, 값은 입력칸이 아닌 상자
    `flex h-11 items-center rounded-xl bg-[var(--background)] px-3.5 text-[15px] font-semibold` `12월 5일 (토)`.
    아래 `mt-1 text-xs ${FAINT}` `다른 날은 달력에서 골라 주세요.`
  - `시간` (필수) — `<input type="time" step={600} required className={INPUT_CLASS_NAME}>`. 미팅을 고르면 여기로 포커스.
- `메모` (선택) — `<textarea rows={3} maxLength={1000} className={INPUT_TEXTAREA_CLASS_NAME} placeholder="예: 연남동 매물 2곳 같이 보기">`.
- 저장 실패 문구는 입력칸 아래 `ERROR_BOX_CLASS_NAME` `role="alert"`.

[미팅 일정 추가]: 시간이 비었거나 저장 중이면 `disabled`. 저장 중 글자 `추가하는 중...`.
요청 `addMeetingSchedule(code, { meetAt: `${date}T${time}:00+09:00`, memo: memo.trim() || null })`.

| 결과 | 동작 |
| --- | --- |
| 성공 | `onSaved()`(달력 다시 불러옴) → 단계 `day`, 찾기 상태 비움, 포커스 [일정 추가] 버튼. 새 줄이 목록에 보이는 것이 확인이다(따로 알림 없음) |
| 409 같은 시각 | `이 미팅에 같은 시각 일정이 이미 있어요.` |
| 409 진행중단 | `진행중단된 미팅이라 일정을 더할 수 없어요.` (사이에 누가 중단한 경우) |
| 그 밖 | `일정을 더하지 못했습니다. 잠시 후 다시 시도해 주세요.` |

409 두 경우는 백엔드 오류 코드로 나눈다(나눌 수 없으면 개발이 팀장에게 알린다).

### 2-5. `contract` — 계약 폼으로

[이 미팅으로 계약 진행] → `router.push('/goodplace/contracts/new?meeting={code}&date={date}')`. 페이지 이동으로 모달이 닫힌다.

## 3. 폼으로 넘긴 뒤 (`?date=`)

`date`는 `parseDateKey`로 검사. 틀리거나 없으면 **없는 것처럼** 지금 동작 그대로.

### 3-1. 새 미팅 (`/goodplace/meetings/new?date=2026-12-05`)

- `GoodplaceNewMeeting`이 `date`를 읽어 `GoodplaceMeetingForm`에 `initialDate`로 넘긴다.
- 라벨 `미팅 일시` → **`첫 미팅 일시`**(새 미팅은 `date`가 없어도). 날짜 칸 = `date`, 시간 칸 = 빈칸.
- 저장 성공: `date`가 있으면 `/goodplace/schedule?month={저장한 날짜의 YYYY-MM}&day={저장한 날짜}`(폼에서 날짜를 바꿨으면 바뀐 날), 없으면 지금처럼 미팅 상세.
- [취소]: `date`가 있으면 `/goodplace/schedule?month={date의 YYYY-MM}&day={date}`, 없으면 지금처럼 `/goodplace/meetings`.

### 3-2. 미팅 수정 (`/goodplace/meetings/{code}/edit`)

- `첫 미팅 일시`(날짜·시간) 칸을 **뺀다**. 그 자리에 안내 없음(일정은 상세의 `미팅 일정`에서).
- `toInput`에서 `meetAt`을 보내지 않는다(백오피스 수정 DTO에 `meetAt` 없음).
- 수정 폼은 접지 않는다. 3-4의 두 묶음을 모두 펼쳐 보이고, 선택 칸 라벨 옆 `(선택)`도 같다. 상세의 [정보 채우기]로 오면 `#later` 묶음으로 스크롤하고 그 묶음의 첫 빈 칸에 포커스.

### 3-4. 미팅 폼의 필수·선택 나누기 (사용자 결정 2026-12-02)

일정부터 먼저 잡을 수 있게 필수 칸을 줄인다.

| 필수 | 선택 ("나중에 채워도 돼요") |
| --- | --- |
| 고객, 제목(미팅 이름), 첫 미팅 일시(새 미팅만) | 유입 경로, 관심 상권, 희망 업종, 희망 평수, 희망 층수, 희망 임대료, 최대 가용 보증금, 최대 가용 권리금, 예산(자동), 미팅 내용(새 미팅만) |

폼 구성(위에서부터, `HERO` 카드 하나):

1. 묶음 `미팅` (`FORM_SECTION_TITLE`): 고객 · 제목 · 첫 미팅 일시. 모두 `required`(라벨 별표 지금 그대로). 수정 폼은 고객(읽기만) · 제목.
2. 묶음 `나중에 채워도 돼요` (`id="later"`): 안 순서는 지금과 같게 작은 머리로 나눈다 —
   `유입 경로` → `희망 조건`(관심 상권·희망 업종·평수·층수) → `금액`(희망 임대료·최대 가용 보증금·권리금·예산) → `미팅 내용`(새 미팅만).
   작은 머리 `text-[13px] font-bold text-[var(--muted)]`, 작은 묶음 사이 `gap-6`. 칸들은 `required` 없음.

**새 미팅에서는 2번 묶음을 접어 둔다**(추천). 이유: 일정에서 손님·날짜만 넣고 바로 저장하는 일이 많고, 칸 10개가 펼쳐져 있으면 다 채워야 할 것처럼 보인다.

- 접힌 모양: 묶음 머리 자리에 버튼 하나
  `<button type="button" aria-expanded={open} aria-controls="later-fields" className={`group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--background)] px-4 py-3.5 text-left transition hover:bg-[var(--line)]/60 ${FOCUS}`}>`
  왼쪽 `text-[15px] font-bold` `나중에 채워도 돼요` + 아래 `text-[13px] text-[var(--muted)]` `유입 경로, 희망 조건, 금액, 미팅 내용`,
  오른쪽 `Icon chevron-down size-4 text-[var(--muted)] transition group-aria-expanded:rotate-180`.
- 펼치면 버튼은 그대로 머리로 남고(다시 누르면 접힘) 아래에 칸들이 나온다. 접어도 넣은 값은 지우지 않고 저장 때 보낸다.
- 접힌 상태에서 넣은 값이 있으면 설명 줄을 `3칸 입력함`으로 바꾼다(숨은 값을 알게).
- 펼침 여부는 주소에 남기지 않는다. 수정 폼은 늘 펼침(버튼 없이 일반 묶음 제목).

입력 규칙:

- 빈 선택 칸은 `null`로 보낸다(0으로 바꾸지 않는다). 예산은 보증금·권리금 둘 다 있을 때만 계산해 보이고, 아니면 `-`.
- 희망 평수: 최소·최대 중 하나만 넣으면 `희망 평수는 최소와 최대를 함께 넣어 주세요.`(칸 아래 `text-xs text-[var(--error)]`, `aria-invalid`). 둘 다 비면 통과.
- 유입 경로 칩: 아무것도 안 눌러도 된다. 눌린 칩을 다시 누르면 풀린다(`aria-pressed` 토글). `기타`를 고르면 `기타 유입 경로` 글자칸은 필수.
- 미팅 내용이 비면 첫 기록을 만들지 않는다(백엔드 규칙은 기획 확인. 이슈에 반영 필요).
- 저장 오류 문구·버튼은 지금 그대로.

### 3-5. 빈 정보 보이기와 "정보 채우기"

빈 값 표기는 **화면마다 하나로** 정한다.

| 곳 | 빈 값 | 이유 |
| --- | --- | --- |
| 미팅 상세 정보 시트 | `미입력` `text-[15px] font-semibold ${FAINT}` | "없음"이 아니라 "아직 안 넣음"임을 글자로 알린다. 시트는 칸이 커서 글자가 들어간다 |
| 미팅 목록 표, 고객·매물 상세의 미팅 줄, 날짜 모달 | `EMPTY_VALUE`(`-`) | 좁은 칸. 지금 다른 빈 값과 같게 |

- 시트에서 `미입력`인 칸의 보조 줄(㎡ 병기, `보증금 + 권리금`)은 숨긴다. `희망 임대료`는 `월 미입력`이 되지 않게 `월` 앞말도 뺀다.

**정보 채우기 유도 — 미팅 상세 한 곳에만**:

- 정보 시트 카드 맨 아래 줄(빈 선택 칸이 하나라도 있을 때만):
  `<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-[var(--line)]/60 py-3.5">`
  왼쪽 `text-[13px] text-[var(--muted)]` `아직 채우지 않은 정보가 6칸 있어요.` 오른쪽 `ROW_ACTION` `Link` [정보 채우기 ›] → `/goodplace/meetings/{code}/edit#later`.
- 다 채우면 줄이 사라진다. 진행중단 미팅에도 보인다(정보 수정은 막지 않음).
- 따로 경고 배지·목록 칩·알림은 만들지 않는다(같은 말을 여러 곳에 하지 않는다).
- 셀 칸 수: 선택 칸 중 유입 경로·관심 상권·희망 업종·희망 평수·희망 층수·희망 임대료·최대 가용 보증금·최대 가용 권리금 8칸 기준(예산은 계산값이라 세지 않음, 미팅 내용은 기록이라 세지 않음).

### 3-6. 대시보드 유입 비율 (`dashboard-parts.tsx` `InflowCard`)

유입 경로가 빈 미팅을 `미입력` 칸으로 센다(사용자 확정). **비율은 입력된 미팅끼리만 내고, `미입력`은 막대 밖 한 줄로 둔다**(→ 결정 3).

- 응답 `InflowCounts`에 `unknown`(유입 경로 없음 미팅 수)을 더한다. `INFLOW_SOURCES`·막대·범례 3줄은 그대로, `total`은 세 경로 합.
- 머리 오른쪽 `전체 미팅 {세 경로 합 + unknown}건`.
- 범례 아래, `unknown > 0`일 때만:
  `<p className="mt-3 flex items-center justify-between border-t border-[var(--line)]/60 pt-3 text-[13px] text-[var(--muted)]">`
  왼쪽 `미입력` + `${FAINT}` ` · 비율에서 뺐어요`, 오른쪽 `w-12 text-right tabular-nums` `5건`. 점·막대 조각 없음.
- 모두 미입력이면(세 경로 합 0, unknown > 0): 빈 막대 + `아직 유입 경로를 넣은 미팅이 없습니다` + 위 미입력 줄.
- 설명서 `dashboard.ts`에 "유입 경로를 넣지 않은 미팅은 비율에서 빼고 따로 센다" 한 줄.

### 3-3. 새 계약 (`/goodplace/contracts/new?meeting=7K3FQ9AM&date=2026-12-05`)

- `GoodplaceNewContract`가 `date`를 읽어 `GoodplaceContractForm`에 `initialContractedOn`으로 넘긴다. `계약 일자` = `date`(없으면 지금처럼 오늘).
- `대상 매물`은 지금 것 그대로: 미팅 매물 먼저(`suggestions`), 검색 `매물 번호, 이름, 주소로 검색`, `BLOCKED_LISTING_STATUSES`(계약중·계약완료) 고를 수 없음.
- 저장 성공: `date`가 있으면 `/goodplace/schedule?month=…&day={저장한 계약 일자}`, 없으면 계약 상세.
- [취소]: `date`가 있으면 `?day={date}` 그날 모달, 없으면 미팅 상세.
- 미팅이 계약할 수 없는 상태면 지금 `Notice` 그대로(모달에서 이미 막아서 드물다).
- **미팅 정보가 비어 있어도 계약할 수 있다**(사용자 확정). 계약 폼·모달에서 빈 정보로 막거나 경고하지 않는다.

돌아오면 그날 모달 `day` 단계가 열리고 새 미팅(첫 미팅 줄)·새 계약 줄이 보인다. 이것이 저장 확인이다.

## 4. 미팅 상세 (`goodplace-meeting-detail.tsx`)

### 4-1. 정보 시트

`고객` 묶음의 `미팅 일시` 칸 → **`다음 미팅`** 하나(→ 결정 2). 값 `formatSeoulDateTime(nextMeetAt)` 또는 `EMPTY_VALUE`.
첫 미팅은 바로 아래 `미팅 일정` 첫 줄에 있으므로 시트에 다시 쓰지 않는다. 묶음은 이름·연락처·다음 미팅·유입 경로 4칸 그대로.

### 4-2. 새 묶음 `미팅 일정` (`components/goodplace-meeting-schedules.tsx`, 새 파일)

자리: 정보 시트 바로 아래, `미팅 매물` 위.

- 머리 `GroupHead title="미팅 일정" count="{n}건"` + 오른쪽 `SMALL` [＋ 일정 추가](`Icon plus size-3.5`). 진행중단 미팅이면 버튼을 숨긴다.
- 카드 `<section aria-label="미팅 일정" className={`${CARD_CLASS_NAME} px-5 py-1 md:px-6`}>` 안
  `<ol className="divide-y divide-[var(--line)]/60">` (기록 카드와 같은 틀). 시각순(오래된 것 위). 0건은 없다(늘 1건 이상).
- 줄 `li`: 데스크톱 `grid grid-cols-[188px_minmax(0,1fr)_auto] items-baseline gap-4 py-3.5`,
  모바일 `grid-cols-[minmax(0,1fr)_auto]`(일시 | 버튼, 태그·메모는 아래 줄 `col-span-2`).

| 칸 | 내용 |
| --- | --- |
| 일시 | `text-[15px] font-bold tabular-nums` `12월 5일 (토) 14:00` (`formatDayHeadingFrom(날짜, today)` + 시각. 해가 다르면 해 붙음) |
| 가운데 | 태그 줄 `flex flex-wrap items-center gap-1.5`: 순번 `TAG_CLASS_NAME` `첫 미팅`/`2번째 미팅`, 다음 일정이면 `다음` 태그 `bg-[var(--brand-soft)] text-[var(--brand-strong)]`(같은 태그 모양). 메모 `mt-1 text-sm text-[var(--muted)] whitespace-pre-wrap break-words` |
| 버튼 | `flex gap-3`: `TEXT_BUTTON` [수정] · `TEXT_BUTTON` [삭제](호버 `hover:text-[var(--error)]`). `aria-label` `12월 5일 (토) 14:00 일정 수정` / `… 삭제` |

- 지난 일정(`meetAt < 지금`): 일시 글자를 `text-[var(--muted)]`로 흐리게 + 일시 뒤 `<span className="sr-only">, 지난 일정</span>`. 태그·버튼은 그대로.
- `다음` 태그는 `meetAt ≥ 지금`인 첫 줄 하나에만.
- 일정이 **하나뿐이면** [삭제]를 `disabled` + `aria-describedby`로 그 줄 아래 `col-span-full text-xs ${FAINT}` `하나뿐인 일정은 지울 수 없어요.`
- **진행중단 미팅**: [수정]·[삭제]·[일정 추가]를 숨기고, 카드 맨 아래 줄 대신 머리 아래 `mb-2 text-[13px] text-[var(--muted)]`
  `진행중단된 미팅이라 일정을 바꿀 수 없어요. 미팅을 재개하면 바꿀 수 있어요.` (ADR은 추가·수정만 409로 정했다. 화면은 삭제도 숨긴다. 백엔드도 삭제를 409로 맞출지 기획에 넘긴다)

### 4-3. 일정 추가·수정 모달 (`MeetingScheduleDialog`)

공통 `Modal`(가운데 모달, `sheetOnMobile` 없음, 기본 32rem).

- 제목 `미팅 일정 추가` / `미팅 일정 수정`. 설명: 추가 `{미팅 제목}`, 수정 `{미팅 제목} · 2번째 미팅`.
- 본문 `grid gap-4`:
  - 한 줄 `grid grid-cols-2 gap-3`: `날짜`(`type="date"`, 필수, `data-autofocus`) · `시간`(`type="time" step={600}`, 필수). 라벨은 2-4와 같은 모양.
    추가 때 처음 값: 날짜 빈칸, 시간 빈칸. 수정 때: 그 일정 값.
  - `메모`(선택) `textarea rows={3} maxLength={1000}`.
  - 수정하는 일정이 **첫 미팅**이고 날짜를 바꾸면 아래 `text-[13px] text-[var(--warning)]` `첫 미팅 일시가 바뀌면 계약 성사률의 달이 바뀔 수 있어요.`
  - 오류 `ERROR_BOX` `role="alert"`(2-4 표와 같은 문구, 그 밖은 `일정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.`).
- 아래: `SECONDARY` [취소] · `PRIMARY` [추가]/[저장](저장 중 `저장 중...`). 날짜·시간이 비면 `disabled`.
- 성공: 응답 `MeetingDetail`로 `onChange` → 모달 닫힘 → 포커스는 [일정 추가](추가) 또는 그 줄 [수정](수정)으로.

### 4-4. 삭제 확인 (`ConfirmDialog tone="danger"`)

- 제목 `미팅 일정 삭제`, 확인 [삭제], 진행 `지우는 중...`.
- 본문:
  `<strong>12월 5일 (토) 14:00</strong> 일정을 지울까요? 지운 일정은 되돌릴 수 없어요.`
  첫 일정이면 다음 줄 `mt-2 block text-[var(--warning)]`:
  `첫 미팅 일시가 {다음 일정의 M월 D일}로 바뀝니다. 계약 성사률의 달이 바뀔 수 있어요.` (예: `12월 9일`, `formatMonthDay`)
- 오류: 409 `하나뿐인 일정은 지울 수 없어요.`, 그 밖 `일정을 지우지 못했습니다. 잠시 후 다시 시도해 주세요.`
- 성공: `onChange(응답)`. 포커스는 묶음 머리 [일정 추가](없으면 묶음 제목).

## 5. 미팅 목록 (`goodplace-meeting-pages.tsx`)

- `미팅 일시` 열 → **`첫 미팅`**(key·sortField `meetAt` 그대로, 기본 정렬 그대로).
- 바로 오른쪽에 **`다음 미팅`** 열(정렬 없음): `formatSeoulDateTime(nextMeetAt)` `whitespace-nowrap tabular-nums`, 없으면 `EMPTY_VALUE`.
- `minWidth` `68rem` → `74rem`.
- 관심 상권·희망 업종·예산이 빈 행은 `EMPTY_VALUE`(`-`). 이 열들로 정렬하면 빈 값은 맨 뒤(백엔드 `NULLS LAST`, 개발 확인).
- 목록 검색에서 `관심 상권`·`희망 업종`으로 찾을 때 빈 값 행은 그냥 안 나온다(따로 처리 없음).
- 고객 상세·매물 상세의 미팅 목록 라벨 `미팅 일시` → `첫 미팅 일시`(라벨만).

## 6. 포커스·키보드

- 모달 열 때 제목(`focusTitleOnOpen`). `choose`로 가면 첫 줄([새 미팅]), `schedule`·`contract`로 가면 찾기 입력칸, [이전]으로 돌아오면 직전 단계에서 누른 버튼.
  단계 바꿀 때 `pendingFocusRef`로 직접 `focus()`(초이돌상과 같음).
- 미팅을 고르면 `schedule`은 시간 칸, `contract`는 주 버튼으로 포커스.
- 닫을 때 그 날 칸으로(달력이 맡음).

## 7. 모바일 (768 미만)

- 날짜 모달은 시트(`sheetOnMobile`). 좌우 16px, 가로 스크롤 없음: 이름·제목은 `truncate`, `dl`은 `minmax(0,1fr)`, 메모 `break-words`.
- 모달 행의 화살표 숨김. 잔금 금액·배지는 오른쪽 세로로 쌓여 375px에서 넘치지 않는다.
- `schedule` 날짜·시간 두 칸은 375px에서도 한 줄(각 약 160px).
- 미팅 상세 `미팅 일정` 줄: 일시 | [수정][삭제] 한 줄, 아래 태그·메모.

## 8. 쓰는 것

- 기존: `Modal`(옵션 그대로), `ConfirmDialog`, `GroupHead`, `GoodplaceStatusBadge`, `Icon`(`plus`·`chevron-right`·`chevron-left`·`x`), `formatDayHeadingFrom`·`formatMonthDay`·`parseDateKey`, `formatSeoulDateTime`·`toSeoulDateAndTime`, `formatPhone`, `lib/ui`의 `PRIMARY`·`SECONDARY`·`SMALL`·`TEXT_BUTTON`·`INPUT`·`INPUT_TEXTAREA`·`ERROR_BOX`·`TAG`·`CARD`·`FOCUS`·`FAINT`·`EMPTY_VALUE`.
- 새로: `components/goodplace-day-dialog.tsx`, `components/goodplace-meeting-schedules.tsx`, `lib/goodplace-meeting-search.ts`(+테스트), `formatMeetingSequence`, API 함수 `addMeetingSchedule`·`updateMeetingSchedule`·`removeMeetingSchedule`.
- 새 아이콘 없음. 새 색 없음.
- 초이돌상 모달에서 굿플레이스와 똑같아지는 조각(`ResultMessage`, 찾기 줄, 결과 행 틀)은 두 곳이 됐으니 개발이 공통으로 뺄지 판단한다(억지로 합치지 않는다).

## 9. 개발 작업과 수락 기준

1. **일정 화면 정리**(1절): 아래 목록 없음, [오늘]은 이번 달이면 꺼짐, 칸 `aria-haspopup`·로빙 tabindex·방향키, `?day=`.
   - 날짜 칸을 누르면 모달이 열리고, 새로고침해도 열려 있다. 닫으면 `day`가 빠지고 그 칸에 포커스가 간다.
   - 범례가 `미팅 (미팅 일정)`이다.
2. **모달 `day` 단계**(2-1).
   - 한 미팅의 일정 셋이 서로 다른 날에 `첫 미팅`·`2번째 미팅`·`3번째 미팅`으로 보인다. 메모가 있으면 두 줄까지 보인다.
   - 계약·잔금 줄이 미팅보다 위에 있고, 잔금 줄에 금액과 계약 상태 배지가 있다. 각 줄을 누르면 미팅·계약 상세로 간다.
   - 불러오는 중·없음·실패 문구가 명세대로다.
3. **`choose` 단계**(2-2). [새 미팅]은 `/goodplace/meetings/new?date=`로 간다.
4. **미팅 찾기**(2-3).
   - `7k3f q9am`, `7K3F-Q9AM`, 고객 이름 일부, 연락처 숫자 일부(`1234`)로 같은 미팅을 찾는다. 여러 건이면 최대 10건 목록.
   - 입력을 고치면 결과가 지워지고 주 버튼이 꺼진다.
5. **미팅 일정 추가**(2-4).
   - 시간을 넣어 저장하면 `day` 단계로 돌아와 새 줄이 보이고, 달력 칸에도 칩이 생긴다.
   - 진행중단 미팅은 이유와 [미팅 보기]가 나오고 저장할 수 없다. 같은 시각이면 문구가 나온다.
6. **새 계약**(2-3, 2-5, 3-3).
   - 미팅중·계약취소만 주 버튼이 켜지고, 계약중·계약완료·진행중단은 이유 문구가 나온다.
   - 계약 폼의 계약 일자가 고른 날이고, 미팅 매물이 먼저 보이며, 계약중·계약완료 매물은 고를 수 없다.
   - 저장하면 저장한 계약 일자의 그날 모달로 돌아와 계약 줄이 보인다. [취소]는 고른 날 모달로.
7. **새 미팅 폼**(3-1). 라벨 `첫 미팅 일시`, 날짜가 고른 날. 저장하면 그날 모달에 `첫 미팅` 줄이 보인다.
8. **미팅 수정 폼**(3-2). 일시 칸이 없다.
9. **미팅 상세 `미팅 일정`**(4절).
   - 시트에 `다음 미팅`이 있고 `미팅 일시`가 없다.
   - 일정 추가·수정·삭제가 된다. 일정이 하나뿐이면 [삭제]가 꺼져 있고 이유가 보인다.
   - 첫 일정을 지우면 확인 창에 `첫 미팅 일시가 12월 9일로 바뀝니다. 계약 성사률의 달이 바뀔 수 있어요.`가 나온다.
   - 진행중단 미팅에서는 추가·수정·삭제 버튼이 없고 안내 한 줄이 보인다.
   - 지난 일정은 흐리고, 다가오는 첫 일정에 `다음` 태그가 있다.
10. **미팅 목록**(5절). `첫 미팅`(정렬됨)·`다음 미팅`(없으면 `-`) 열.
11. **모바일**: 375px에서 날짜 모달이 아래 시트로 열리고 가로 스크롤이 없다. 미팅 상세 일정 줄이 넘치지 않는다.
12. **새 미팅 필수 줄이기**(3-4).
   - 고객·제목·첫 미팅 일시만 넣고 저장된다. 새 미팅 폼에서 `나중에 채워도 돼요`가 접혀 있고, 펼치면 10칸이 나온다. 접어도 넣은 값은 저장된다.
   - 희망 평수 한쪽만 넣으면 문구가 나온다. 유입 경로 칩을 다시 누르면 풀린다.
13. **빈 정보 보이기**(3-5).
   - 미팅 상세 시트의 빈 칸이 `미입력`, 목록은 `-`. 빈 칸이 있으면 시트 아래 `아직 채우지 않은 정보가 N칸 있어요.` + [정보 채우기]가 있고, 누르면 수정 폼의 선택 묶음으로 간다.
   - 정보가 빈 미팅도 모달·미팅 상세에서 계약 진행이 된다.
14. **유입 비율**(3-6). 유입 경로 없는 미팅이 있으면 막대 아래 `미입력 · 비율에서 뺐어요  N건` 줄이 있고, 세 경로 %는 입력된 미팅끼리 합 100(반올림 오차 허용).
15. 검증: lint·format·typecheck·test, 미팅 찾기·`date` 검사·순번 문구·유입 비율(unknown) 단위 테스트.

## 10. 팀장에게 확인할 결정

1. **모달·달력 칩에서 미팅 줄의 큰 글자를 고객 이름으로** — 추천: 고객 이름. 사용자가 말한 순서(시간·고객·케이스 번호·N번째·메모)와 맞고,
   하루를 볼 때 "누구를 만나나"가 먼저다. 미팅 제목은 둘째 줄에 둔다. 지금 달력 칩은 `14:00 {미팅 제목}`인데 같은 이유로 `14:00 {고객 이름}`으로 바꾼다.
2. **미팅 상세 정보 시트에 `첫 미팅`·`다음 미팅` 둘 다 둘지** — 추천: `다음 미팅` 하나만. 첫 미팅은 바로 아래 `미팅 일정` 첫 줄(`첫 미팅` 태그)에 있어 두 번 보이고,
   시트 `고객` 묶음 4칸도 그대로 맞는다. (이슈 초안은 둘 다라 기획 문서도 고쳐야 한다.)
3. **유입 비율에서 `미입력`을 % 계산에 넣을지** — 추천: 넣지 않는다. 막대·%는 유입 경로를 넣은 미팅끼리 내고, `미입력 N건`은 막대 아래 한 줄로 따로 센다.
   미입력을 막대 조각으로 넣으면 일정부터 잡은 미팅이 늘수록 네이버부동산·인스타그램 비율이 같이 줄어 "유입이 줄었다"로 잘못 읽힌다.
   (사용자가 말한 `미입력` 칸이 "막대 안 네 번째 조각"이라는 뜻이었다면 3-6만 바꾸면 된다: 색 `bg-[var(--line)]`, 범례 맨 아래.)
