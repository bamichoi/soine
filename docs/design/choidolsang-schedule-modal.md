# 초이돌상 일정 - 일정 상세 모달 명세

범위: `/choidolsang/schedule` (달력 아래 '고른 날 예약 목록'을 없애고 모달로 옮김), `/choidolsang/reservations/new`(일정에서 온 경우만 조금 바뀜).
시안: `choidolsang-schedule-modal.html` (0 달력 칸 · 1 일정 상세 · 2 예약 일정 추가 · 3 모바일 시트).
따르는 규칙: `goodplace-style-guide.md`(모달·버튼·배지·빈·오류). 색은 `globals.css` 토큰만. 왼쪽 색 막대 금지.
굿플레이스 일정(`goodplace-schedule-calendar.tsx`)은 이번 범위가 아니다.

> **사용자 결정(2026-12-02)**: 연결할 문의는 **문의 번호로 찾기**로 고른다. 전체 문의 목록·검색 목록은 이번에 만들지 않는다.

> **2026-12-02 ADR-0028로 바뀜(일정 바로 등록)**: 아래 3절(문의 찾기 단계)과 일정 제목 줄 [문의 추가]는 없앴다.
> 지금 흐름은 이렇다. 시안 없이 굿플레이스 날짜 창(`goodplace-day-dialog.tsx`의 `ChooseStep`) 모양을 그대로 따른다.
>
> - 일정 제목 줄에는 [오늘]만 남는다.
> - 날짜 창 1단계 아래 버튼은 `PRIMARY` `일정 등록`(앞 `plus`). 누르면 같은 창이 2단계 `일정 등록`으로 바뀐다.
>   제목 `12월 5일 (토) 일정 등록`, 설명 `남길 일을 골라 주세요.`, 아래 버튼은 [이전](돌아오면 포커스가 [일정 등록]으로).
> - 2단계는 줄 전체가 눌리는 선택 3개(오른쪽 `chevron-right`, 처음 포커스는 첫 줄). 고르면 **폼 페이지로 이동**한다.
>   `돌잔치 예약 일정 등록` / `거절한 고객 등록` / `예약하지 않은 고객 등록` →
>   `/choidolsang/schedule/new?type=reservation|rejected|pending&date=YYYY-MM-DD`.
> - 돌잔치 예약 일정 폼은 예약 확정 폼과 같고(맨 위 문의 줄 없음), 행사 묶음에 `카카오톡 닉네임`(예약자 연락처 아래)과
>   `문의 내용`(묶음 끝, 여러 줄)을 선택 칸으로 더한다.
>   저장하면 그날 창으로 돌아와 새 예약이 보인다.
> - 거절한 고객·예약하지 않은 고객 폼은 문의 추가 폼과 같고 상태 칸이 없다. 희망 예약 날짜는 고른 날, 시간은 빈칸이며
>   시간 없이도 저장된다. 저장하면 그날 창 위에 한 줄 확인(`거절한 고객을 남겼습니다.` / `예약하지 않은 고객을 남겼습니다.`,
>   `output` 요소, `--success-soft` 바탕 + `check` 아이콘)이 보인다. 주소의 `saved`는 한 번 읽고 지운다.
> - 날짜 창·예약 목록·예약 상세·예약 수정 폼에는 문의 번호·문의 링크가 없다.

## 0. 이 화면이 답하는 질문

- 달력: "이달 어느 날에 예약이 있나?"
- 모달: "**이날 예약은 누구 것이고, 여기에 예약을 하나 더 넣으려면?**"

## 1. 일정 화면 (바뀌는 것만)

- `MonthCalendar` 아래 `DayReservations`(묶음 머리 + 행 카드 목록)를 **지운다**. `ReservationRow`, `BADGE_CLASS_NAMES`도 쓸 곳이 없으면 지운다.
- '고른 날' 개념(`selectedDate`, `activeDate`, 칸의 `aria-pressed`)을 없앤다.
  칸 바탕 `bg-[var(--brand-soft)]`는 **모달이 열린 날 칸에만** 준다(모달 뒤로 어느 날인지 보이게). 예약중 칩 흰 바탕 규칙(`chipClassName`)도 이 조건으로 바꾼다.
- [오늘] 버튼: 이번 달로 간다. **이번 달을 보고 있으면 `disabled`**. 모달은 열지 않는다.
- 달력 칸·범례·오류 띠·월 이동은 그대로.

### 달력 칸 (`DayCell`)

- 지금처럼 `<td>` 안 `<button type="button">`. `cursor-pointer` 유지.
- `aria-pressed` 지우고 `aria-haspopup="dialog"` 단다.
- `aria-label`: `{formatDayHeading(date)} 예약 {N}건` / 0건이면 `{…} 예약 없음` / 오늘이면 끝에 `, 오늘`.
  예: `12월 5일 (토) 예약 2건`, `12월 2일 (수) 예약 1건, 오늘`, `12월 9일 (수) 예약 없음`.
  불러오는 중에는 건수를 모르므로 `{…}`만.
- 다른 달 날짜(`opacity-40`) 칸도 누를 수 있다. 그 날 모달을 연다(달은 바꾸지 않음).

### 키보드 (달력)

- 칸 42개를 Tab으로 다 지나지 않게 **로빙 tabindex**: 한 칸만 `tabIndex=0`, 나머지 `-1`.
  - Tab으로 들어오면: 마지막으로 포커스했던 칸 → 없으면 오늘(이번 달일 때) → 없으면 그 달 1일.
  - `←` `→` 하루, `↑` `↓` 일주일. 보이는 칸(6주) 끝에서는 멈춘다. `Home`/`End` 그 주 첫날/끝날.
  - `Enter`/`Space` 모달 열기(버튼 기본 동작).
- 달을 넘기면 포커스 칸은 새 달 1일(이번 달이면 오늘)로 정한다.

## 2. 일정 상세 모달 (1단계)

컴포넌트: 새 파일 `components/choidolsang-day-dialog.tsx`의 `ChoidolsangDayDialog`. 틀은 공통 `Modal`.
`widthClassName="w-[min(34rem,calc(100vw-2rem))]"`, `sheetOnMobile`(5절에서 `Modal`에 더할 옵션).

### 위에서부터

1. **머리**: `title` = `formatDayHeading(date)` 예: `12월 5일 (토)`.
   `description` = `예약 2건` / `예약 없음` / 오늘이면 앞에 `오늘 · `. 불러오는 중이면 description 없음.
   다른 해면 제목에 해를 붙인다: `2027년 1월 3일 (일)`.
2. **본문 - 그날 예약 목록** (달력이 이미 받은 `byDate` 그대로. 따로 부르지 않는다)
   - `<ul aria-label="{제목} 예약" className="-mx-3 flex flex-col gap-0.5">` (모바일 `max-md:-mx-2`)
   - 행 하나 = `Link href="/choidolsang/reservations/{code}"`
     `group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-3 transition hover:bg-[var(--background)] ${FOCUS_CLASS_NAME}`
     - 시간 `w-12 shrink-0 text-[15px] font-extrabold tabular-nums` (예: 11:00)
     - 가운데 `min-w-0 flex-1`: 예약자 `block truncate text-[15px] font-bold`, 아래 `block truncate text-[13px] text-[var(--muted)]` = `컨셉 · 장소`
     - 오른쪽 `ReservationStatusBadge` + `Icon chevron-right size-4 text-[var(--muted)] transition group-hover:translate-x-0.5` (모바일은 화살표 숨김 `max-md:hidden`)
   - 순서: 행사 시각 순(API 순서 그대로). 예약중·완료만 나온다(취소환불은 달력과 같이 빠짐).
   - 담당자는 넣지 않는다(예약 상세에서 본다).
3. **아래 버튼 줄**: `PRIMARY` `예약 일정 추가` + 앞 `Icon plus size-4`. 닫기는 머리 X와 Esc.

### 상태

| 상태 | 본문 |
| --- | --- |
| 불러오는 중 | `<p className="py-10 text-center text-sm text-[var(--muted)]">불러오고 있습니다.</p>` |
| 예약 없음 | 같은 모양 `이날은 예약이 없습니다.` |
| 불러오기 실패 | `role="alert"` 가운데 `text-sm text-[var(--error)]` `예약 일정을 불러오지 못했습니다.` + `SMALL` [다시 시도] (달력의 `reloadKey` 올림) |

모달 안은 흰 바탕이므로 `Notice`·`ErrorNotice`(흰 카드)를 그대로 쓰지 않고 카드 없이 같은 글자만 둔다.
[예약 일정 추가]는 세 상태 모두 누를 수 있다.

### 지난 날짜

지난 날도 [예약 일정 추가]를 그대로 보여 준다(백엔드도 지난 행사 시각을 막지 않는다). 따로 경고하지 않는다. → 결정 2.

## 3. 예약 일정 추가 (같은 모달 2단계)

[예약 일정 추가]를 누르면 **같은 모달의 내용이 바뀐다**(모달을 겹치지 않는다). 1단계로는 [이전].

- `title` `예약 일정 추가`, `description` `12월 5일 (토)에 연결할 문의 번호를 입력해 주세요.`
- 본문 위: 입력칸 + [찾기] (`goodplace-customer-search-dialog.tsx`와 같은 줄 모양)
  - `<input data-autofocus aria-label="문의 번호" type="text" maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="예: 7K3FQ9AM" className={`${INPUT_CLASS_NAME} font-mono uppercase tracking-wide placeholder:font-sans placeholder:normal-case placeholder:tracking-normal`} />`
  - [찾기] `SECONDARY` `h-11`. 빈칸이거나 찾는 중이면 `disabled`. 입력칸에서 `Enter`(한글 조합 중 제외)도 찾기.
    (주 버튼은 아래 [이 문의로 예약 일정 추가] 하나라서 찾기는 보조.)
  - 입력칸 아래 `mt-1.5 text-xs ${FAINT_CLASS_NAME}` `문의 목록·상세에 있는 8자리 번호입니다.`
- 본문 아래: 결과 자리 `mt-5 min-h-40` `aria-live="polite"`
- 아래 버튼 줄: `SECONDARY` [이전] · `PRIMARY` [이 문의로 예약 일정 추가].
  주 버튼은 **예약할 수 있는 문의를 찾았을 때만** 켜진다. 나머지는 `disabled`(자리는 그대로 둬서 버튼이 움직이지 않게).

### 번호 입력 규칙 (찾을 때 한 번 정리)

1. 앞뒤 공백, 가운데 공백, `-`를 지운다. (`'7k3f q9am'`, `'7K3F-Q9AM'` → `7K3FQ9AM`)
2. 대문자로 바꾼다.
3. 헷갈리는 글자를 바꾼다: `O`→`0`, `I`·`L`→`1`. (문의 번호는 Crockford Base32라 I·L·O·U를 쓰지 않는다. `U`는 그대로 두어 못 찾음이 된다.)
4. `/^[0-9A-Z]{1,16}$/`에 맞지 않으면(한글·기호 등) 서버에 묻지 않고 입력칸 아래에
   `text-xs text-[var(--error)]` `문의 번호는 영문과 숫자로 입력해 주세요.` (`aria-invalid`, `aria-describedby` 연결)
5. 정리한 번호로 `getInquiry(code)`.

입력칸 값을 바꾸면 결과를 지우고 처음 상태로 돌린다(낡은 결과로 버튼이 켜져 있지 않게).

### 결과

찾으면 문의 카드 하나 `<article aria-label="찾은 문의" className="rounded-xl bg-[var(--background)] p-4">`:

- 윗줄 `flex items-center justify-between`: 번호 `font-mono text-[13px] ${FAINT}` `translate="no"` + `InquiryStatusBadge`
- 내용 첫 줄 `mt-2 line-clamp-2 text-[15px] font-bold` (`getFirstLine(content)`)
- `dl` `mt-3 grid grid-cols-[84px_1fr] gap-y-1 text-[13px]`, `dt` muted, `dd` `font-semibold`
  - 문의일 `2026.11.20` (`formatInquiryDate`)
  - 희망 예약일시 `2026.12.07 14:00` (`formatSeoulDateTime`), 없으면 `EMPTY_VALUE`
  - 장소, 없으면 `EMPTY_VALUE`
- 카드 아래 안내 한 줄 `mt-3 text-[13px]` (아래 표)

| 찾은 문의 | 주 버튼 | 카드 아래 문구 |
| --- | --- | --- |
| 대기, 희망일 = 고른 날 또는 없음 | 켜짐 | 없음 |
| 대기, 희망일 ≠ 고른 날 | 켜짐 | muted `희망 예약일(12월 7일)과 다른 날입니다. 예약 폼의 행사 날짜는 12월 5일로 채웁니다.` |
| 거절 | 켜짐 | `text-[var(--warning)]` `거절한 문의입니다. 예약하면 예약확정으로 바뀝니다.` (희망일 다르면 위 문구를 다음 줄에 더함) → 결정 1 |
| 예약확정 (또는 `reservationCode` 있음) | 꺼짐 | muted `이미 예약확정된 문의입니다.` + 글자 링크 [예약 보기] → `/choidolsang/reservations/{reservationCode}` |
| 취소 | 꺼짐 | muted `예약이 취소된 문의라 다시 예약할 수 없습니다.` + [예약 보기] (reservationCode 있을 때) |

예약할 수 있는 조건은 백엔드와 같게 **상태가 대기·거절이고 `reservationCode`가 없음**
(`reservations.service.ts` `RESERVABLE_INQUIRY_STATUSES`, 문의 상세의 [예약 진행]도 같은 조건).
[예약 보기] 링크: `rounded-sm font-semibold text-[var(--brand)] underline underline-offset-2 hover:text-[var(--brand-hover)] cursor-pointer` + FOCUS.

찾지 못하거나 실패하면 카드 대신 가운데 글자 `flex min-h-40 flex-col items-center justify-center gap-3 text-center text-sm text-[var(--muted)]`:

| 경우 | 문구 |
| --- | --- |
| 찾는 중 | `찾고 있습니다.` |
| 404 (없음·삭제됨) | `‘7K3FQ9AN’ 문의를 찾지 못했습니다.` (번호 `font-mono text-[var(--foreground)]`) 줄바꿈 `번호를 다시 확인해 주세요.` |
| 그 밖의 실패 | `text-[var(--error)]` `문의를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.` + `SMALL` [다시 시도] |

찾기 전에는 결과 자리를 비워 둔다(위 안내 한 줄이면 충분).

### [이 문의로 예약 일정 추가]를 누르면

`router.push('/choidolsang/reservations/new?inquiry={CODE}&date={YYYY-MM-DD}')`. 모달은 페이지 이동으로 닫힌다.

## 4. 예약 확정 폼으로 넘기기 (모달 안 폼 아님)

**추천: 이동 방식.** 이유:
- 예약 폼은 담당·행사·아기·상품·금액 5묶음, 입력 15개가 넘는 긴 폼이다. 모달(모바일 시트)에 넣으면 스크롤이 길고, 실수로 닫히면 다 날아간다.
- 이미 검증된 `ChoidolsangReservationCreate`·저장 오류 문구를 그대로 쓴다. 같은 폼을 두 곳에 두지 않는다.

### 주소

`/choidolsang/reservations/new?inquiry=7K3FQ9AM&date=2026-12-05`

- `date`가 있으면 '일정에서 왔다'로 본다. 따로 `from` 값은 두지 않는다.
- `date`는 `YYYY-MM-DD`이고 실제 있는 날짜일 때만 쓴다. 틀리면 **없는 것처럼** 무시한다(오류 화면 없음, 지금 동작 그대로).
- `page.tsx`에서 읽어 `ChoidolsangReservationCreate`에 `eventDate?: string`로 넘긴다.

### 미리 채우기 (`getInitialValues`)

| 칸 | `date` 있을 때 |
| --- | --- |
| 행사 날짜 | **`date`** (문의 희망일보다 우선. 일정에서 날을 골랐기 때문) |
| 행사 시간 | 문의 희망 예약일시의 시간. 희망일시가 없으면 빈칸 |
| 나머지 | 지금 규칙 그대로(장소·컨셉·예약금·확정 날짜) |

문의 희망일이 있고 `date`와 다르면 행사 날짜·시간 칸 `hint`를 두 줄로:
`한국 시간 기준입니다.` / `문의 희망 예약일시: 2026.12.07 14:00` (모달에서 본 것을 폼에서도 한 번 더 확인).

### 돌아갈 곳

| 동작 | `date` 있을 때 | `date` 없을 때 |
| --- | --- | --- |
| 저장 성공 | `/choidolsang/schedule?month={저장된 행사일 YYYY-MM}&day={저장된 행사일}` | 지금처럼 예약 상세 |
| [취소] | `/choidolsang/schedule?month={date의 YYYY-MM}&day={date}` | 지금처럼 문의 상세 |

- 저장 성공 때는 **폼에서 고친 최종 행사일** 기준이다(폼에서 날짜를 바꿨으면 바뀐 날 모달이 열린다).
- 돌아오면 그날 모달이 1단계로 열리고 새 예약이 목록에 보인다. 이것이 저장 확인이다(따로 알림 없음).
- 폼 위 문의 링크(문의 상세로 가는 줄)는 그대로.

## 5. 모바일 (768 미만)

- 모달은 **아래에서 올라오는 시트**. 공통 `Modal`에 `sheetOnMobile?: boolean` 옵션을 더한다(기본 false라 다른 모달은 그대로).
  켜면 `dialog`에 더할 클래스:
  `max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:m-0 max-md:w-full max-md:max-w-none max-md:max-h-[88dvh] max-md:rounded-b-none max-md:animate-[guide-sheet-in_200ms_ease-out] motion-reduce:animate-none`
  (안쪽 `max-h`도 `max-md:max-h-[88dvh]`). 키프레임 `guide-sheet-in`은 `globals.css`에 이미 있다.
  머리·본문·아래 줄 좌우 여백 `max-md:px-4`(16px), 아래 줄 `max-md:pb-[max(1.5rem,env(safe-area-inset-bottom))]`, 버튼 `max-md:flex-1`(꽉 차게).
- 뒤 막(시트 바깥)을 누르면 닫는다(`guide-help.tsx` `ModalPanel`과 같은 방법). 데스크톱도 같게.
- 가로 스크롤 없음: 예약자·`컨셉 · 장소`는 `truncate`, 문의 카드 `dl`은 `minmax(0,1fr)`.
- 2단계 [이전]·[이 문의로 예약 일정 추가] 두 버튼이 한 줄에 반반. 375px에서 주 버튼 글자가 넘치면 `이 문의로 추가`로 줄이지 말고 두 줄로 쌓는다(`max-md:flex-col-reverse`).

## 6. 주소에 남길 상태

| 값 | 뜻 |
| --- | --- |
| `month=2026-12` | 보는 달 (지금 그대로. 이번 달이면 생략) |
| `day=2026-12-05` | 이날 모달이 열려 있음 (1단계) |

- 칸을 누르면 `router.replace(…?month&day, { scroll: false })`, 닫으면 `day`를 지운다. 월 이동처럼 replace라 뒤로가기 기록이 쌓이지 않는다.
- `day`가 `month`와 다른 달이면(다른 달 날짜 칸) `month`는 그대로 두고 그날 모달만 연다.
  주소에 `day`만 있고 `month`가 없으면 `day`의 달을 보여 준다.
- 틀린 `day`는 무시한다(모달 안 열림).
- 2단계(문의 찾기)와 입력한 번호는 주소에 남기지 않는다. 새로고침하면 1단계로 돌아온다.

## 7. 포커스

- 열 때: 1단계는 모달 머리 제목(`h2 tabIndex={-1}`)에 포커스. 2단계로 가면 번호 입력칸(`data-autofocus`).
  [이전]으로 돌아오면 [예약 일정 추가] 버튼에 포커스.
- 2단계로 넘어갈 때 `Modal` 효과는 다시 돌지 않으므로, 단계 바꿀 때 직접 `focus()`한다.
- 닫을 때: 그 날 칸 버튼으로 포커스를 돌린다(주소로 바로 열린 경우도 그 날 칸). 그 칸이 로빙 tabindex의 현재 칸이 된다.
- Esc·X·뒤 막: 어느 단계든 모달 전체를 닫는다.

## 8. 쓰는 것

- 기존: `Modal`(옵션 하나 추가), `ReservationStatusBadge`, `InquiryStatusBadge`, `Icon`(`x`·`plus`·`chevron-right`), `getInquiry`·`getFirstLine`·`formatInquiryDate`·`formatSeoulDateTime`·`toSeoulDateAndTime`, `formatDayHeading`, `lib/ui`의 `PRIMARY`·`SECONDARY`·`SMALL`·`INPUT`·`FOCUS`·`FAINT`·`EMPTY_VALUE`.
- 새로: `components/choidolsang-day-dialog.tsx`(모달 두 단계), 번호 정리 함수 `normalizeInquiryCodeInput`(`lib/choidolsang-inquiries-api.ts`, 단위 테스트), `date` 파라미터 검사 함수(`lib/calendar.ts`에 `parseDateKey` 같은 이름).
- 새 아이콘 없음. 새 API 없음(`GET choidolsang/inquiries/{code}` 그대로).

## 9. 개발 작업과 수락 기준

1. **일정 화면 정리**: 아래 목록 지우기, 고른 날 상태 지우기, [오늘] 동작 변경.
   - 달력 아래에 아무 목록도 없다. [오늘]은 이번 달이면 꺼져 있다.
2. **달력 칸 접근성**: `aria-haspopup`, `aria-label` 규칙, 로빙 tabindex·방향키.
   - 스크린리더가 `12월 5일 (토) 예약 2건`처럼 읽는다. Tab 한 번으로 달력을 지나가고 방향키로 날을 옮긴다.
3. **일정 상세 모달 1단계** + `?day=` 주소.
   - 칸을 누르면 그날 예약(시간·예약자·컨셉·장소·상태)이 나오고, 행을 누르면 예약 상세로 간다. 빈 날·불러오는 중·실패 문구가 명세대로다.
   - 새로고침해도 같은 날 모달이 열려 있다. 닫으면 주소에서 `day`가 빠지고 포커스가 그 칸으로 돌아간다.
4. **2단계 문의 번호로 찾기**.
   - `7k3f q9am`, `7K3F-Q9AM`, `7K3FQ9AM`이 모두 같은 문의를 찾는다. 한글을 넣으면 서버에 묻지 않고 형식 안내가 나온다.
   - 대기·거절 문의만 주 버튼이 켜지고, 예약확정·취소는 이유 문구와 [예약 보기]가 나온다. 없는 번호는 못 찾음 문구.
   - 번호를 고치면 결과가 지워지고 주 버튼이 꺼진다.
5. **예약 폼 `date` 받기**.
   - `…new?inquiry=X&date=2026-12-05`로 열면 행사 날짜가 12월 5일, 시간은 문의 희망 시간. 희망일이 다르면 힌트 두 번째 줄이 보인다.
   - 저장하면 저장된 행사일의 달·날 모달로 돌아가 새 예약이 보인다. [취소]는 `date` 날 모달로 돌아간다.
   - `date`가 없거나 틀리면 지금과 똑같이 동작한다.
6. **모바일 시트**: `Modal sheetOnMobile`.
   - 375px에서 시트가 아래에서 올라오고, 좌우 16px, 가로 스크롤이 없다. 다른 모달 모양은 바뀌지 않는다.
7. 검증: lint·format·typecheck·test 통과, 번호 정리·`date` 검사 단위 테스트.

## 10. 팀장에게 확인할 결정

1. **거절 문의도 예약할 수 있게 할지** - 추천: 허용. 백엔드와 문의 상세 [예약 진행]이 이미 거절을 허용한다. 대신 노란 문구로 "예약하면 예약확정으로 바뀝니다"를 알린다.
2. **지난 날짜에서도 [예약 일정 추가]를 보여 줄지** - 추천: 보여 준다. 지난 행사를 뒤늦게 적는 일이 있고 백엔드도 막지 않는다. 경고 문구도 두지 않는다.
3. **저장 뒤 돌아갈 곳** - 추천: 일정 화면의 그날 모달(`?month&day`). 새 예약이 목록에 보여 저장 확인이 되고, 이어서 다른 날을 볼 수 있다. 예약 상세가 바로 필요하면 행을 한 번 누르면 된다.
