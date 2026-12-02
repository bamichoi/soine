# 후속 평가 시작 화면 명세

범위: `/{service}/follow-up`(목록 버튼), `/{service}/follow-up/new`(후보·폼), `/{service}/follow-up/{id}`(등록됨 버튼). 두 서비스 같은 화면.
시안: `follow-up-start.html` (주소 끝 `#dark`로 다크). ①목록 제목 줄 ②후보 ③폼 ④지표 칸 상태 ⑤확인 창 ⑥상세 ⑦모바일.
근거: `docs/adr/ADR-0023-단델리온-후속평가-시작.md`(결정 2·4·5·7·8·9), `docs/issues/단델리온-후속평가-시작.md`.
따르는 규칙: `goodplace-style-guide.md`(폼·모달·칩·버튼), `backoffice-theme.md`(다크), `agent-chat.md` 11절(목록·상세).
색·그림자는 `globals.css` 토큰과 그 투명도만. `dark:` 클래스 없음. **왼쪽 색 막대(inset 3px 등)를 쓰지 않는다.**

출시: 지표 자동 생성까지 한 번에(D-2 P2). 그래서 ADR 9절의 "1단계: 직접 입력 칸을 펼쳐 둔다"는 쓰지 않는다. 처음부터 자동 생성 흐름이다.

## 0. 이 화면이 답하는 질문

- 후보: "**평가를 걸 만한 중요 결정 중 아직 안 건 것은 무엇인가?**"
- 폼: "**이 결정이 잘 됐는지 무엇으로, 얼마 동안 볼 것인가?**" — 직원은 목표·배경만 적고, 지표는 AI가 고른 것을 한 줄로 확인한다.
- 확인 창: "**되돌릴 수 없는데, 이대로 시작해도 되나?**"

그래서 폼에서 가장 무게가 큰 것은 목표·배경 입력과 **지표 한 줄 요약**이다. 세부 칸(객체·집계·속성·조건·기준 시각)은 [바꾸기] 안에 접어 둔다.

## 1. 흐름과 주소

```text
목록 /follow-up ──[평가 대상 후보]──▶ /follow-up/new (후보)
                                        │ 행 누름 (router.push)
                                        ▼
                               /follow-up/new?candidate=<actionLogId> (폼)
                                        │ [평가 시작] → 확인 창 → 성공
                                        ▼ router.replace
                               /follow-up/{target.id} + "평가를 시작했어요."
상세 /follow-up/{id} (등록됨) ──[평가 시작]──▶ 확인 창 ──▶ 상세 새로 읽기 + 같은 안내
```

| 주소 값 | 뜻 | 규칙 |
| --- | --- | --- |
| `?candidate=` | 고른 후보(단델리온 액션 로그 id) | UUID가 아니면 무시하고 후보 목록. 새로 고침하면 F1을 다시 불러 같은 후보를 찾는다 |

- 폼 글·지표·AI 결과는 주소에 남기지 않는다(새로 고침하면 비운 폼). 적은 글이 있을 때 떠나면 `beforeunload`만(ADR 9).
- 후보 → 폼은 `push`(뒤로 가기 = 후보 목록), 시작 성공은 `replace`(뒤로 가기로 다 적은 폼에 돌아오지 않게).
- "시작했어요" 안내와 "후보 목록을 새로 불러왔어요" 안내는 주소에 넣지 않는다. 화면 사이 한 번만 쓰는 값(모듈 변수 또는 `sessionStorage` 한 칸, 읽으면 지움)으로 넘긴다.

## 2. 목록 제목 줄 (`follow-up-list.tsx`)

- `PageHead title="후속 평가"` 오른쪽 `children`에 `<Link className={PRIMARY_BUTTON_CLASS_NAME} href="/{service}/follow-up/new">평가 대상 후보</Link>`. 아이콘 없음.
- `/me`의 `scopes`에 `follow_ups.write`가 없으면 링크를 **그리지 않는다**(꺼진 링크 금지, 가이드 4절). `/me`를 못 읽었으면 보인다(누르면 403 문구).
- 모바일: `PageHead` 규칙대로 제목 아래 줄로 내려간다. 버튼 폭은 글자만큼(전체 폭으로 늘리지 않음).
- 같이 고칠 것: 표·모바일 카드의 대상 이름을 `followUpActionTitle`(한글 표시 이름 → 요약 → 액션 이름)로. 지금 `targetName`은 `action.type`부터 본다.

## 3. 후보 화면 `/follow-up/new`

### 3-1. 구성 (위에서 아래)

1. 모바일만 `BackToListLink`(href 목록, `keepQuery={false}`), 글자 "후속 평가".
2. `PageHead title="평가 대상 후보" count="{n}건"`. F1이 100개면 `"최근 100건"`. 로딩·오류 때 건수 없음.
3. (한 번 안내가 있으면) `p role="status"` `mb-3 rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]`. 문구는 3-3 표.
4. 오른쪽 끝 한 줄 `mb-3 flex justify-end`: `text-xs FAINT` "단델리온 기준 · 오후 2:41에 가져옴" + `TEXT_BUTTON` "새로 읽기"(목록 화면과 같은 모양).
5. 표(데스크톱) / 카드 줄(모바일).

### 3-2. 표 (`md` 이상)

목록 화면의 표 모양을 그대로 쓴다(`hidden overflow-x-auto rounded-[18px] bg-[var(--surface)] md:block`, `table w-full min-w-[640px]`, th `h-12 px-5 text-[13px] font-semibold`, 행 `relative cursor-pointer border-b border-[var(--line)]/40 last:border-b-0 hover:bg-[var(--background)]/60 has-[a:focus-visible]:bg-[var(--brand-soft)]`).

| 열 | 내용 | 클래스 |
| --- | --- | --- |
| 실행 | `executedAt` "12. 1. 오후 2:40" (`formatShortDate` + `formatTime`) | `w-[150px] px-5 py-3.5 text-[13px] whitespace-nowrap text-[var(--muted)] tabular-nums` |
| 결정 | `followUpActionTitle(item)`. 행 전체 링크(`after:absolute after:inset-0`) | `block max-w-[320px] truncate font-semibold outline-none` |
| 요약 | `summary`. 결정 이름이 요약과 같으면 `EMPTY_VALUE` (같은 글을 두 번 쓰지 않음) | `max-w-[460px] truncate px-5 py-3.5 text-[var(--muted)]` |
| (빈 머리 `sr-only` "고르기") | `chevron-right` `size-4 FAINT`, 행 호버 때 `text-[var(--brand)] translate-x-0.5` | `w-[52px]`, `aria-hidden` |

- 결정 이름이 `actionType`으로 떨어진 경우(영문 코드): `font-mono text-[13px]` + `translate="no"`.
- `caption sr-only` "평가 대상 후보 {n}건". 정렬은 단델리온 순서 그대로(최근 실행 먼저), 정렬 버튼 없음. 페이지·더 보기 없음(100개 한도).
- 링크 주소 `?candidate={actionLogId}`, `router.push`(기본 `Link`).

### 3-3. 모바일 카드 줄 (`md` 미만)

목록 화면 모바일과 같은 `Link` 카드: `mb-2 block cursor-pointer px-4 py-3.5 transition hover:shadow-(--shadow-lift) ${CARD} ${FOCUS}`.
1줄 실행 시각 `text-xs FAINT tabular-nums` / 2줄 결정 `mt-1 block truncate text-[15px] font-bold` / 3줄 요약 `mt-0.5 line-clamp-2 text-[13px] text-[var(--muted)]`(같으면 줄째 없음).

### 3-4. 상태

| 상태 | 모양 · 문구 |
| --- | --- |
| 불러오는 중 | `Notice` "불러오고 있습니다." |
| 빈 목록 | `Notice` "평가를 시작할 수 있는 중요 결정이 없어요." |
| 5xx·시간 초과·네트워크 | `ErrorNotice` "후보를 가져오지 못했어요. 다시 시도해 주세요." + 다시 시도 |
| 403 `follow_up_write_disabled` 또는 `/me`에 범위 없음 | `Notice` "평가 시작 기능이 아직 켜져 있지 않아요. 운영 담당자에게 알려 주세요." (다시 시도 없음, F1을 부르지 않음) |
| 401·`agent_unavailable` | `Notice` "지금은 후속 평가를 볼 수 없어요." (목록과 같음) |
| 세션 401 | 로그인으로(지금 규칙) |
| 한 번 안내 (폼에서 돌아옴) | 3-1의 노란 줄. 문구: 404 "이 결정을 찾을 수 없어요. 후보 목록을 새로 불러왔어요." / 409 "이 결정은 이미 평가가 있어요. 후보 목록을 새로 불러왔어요." / 주소의 후보가 목록에 없음 "이 결정은 이제 평가를 시작할 수 없어요." |

## 4. 평가 시작 폼 `/follow-up/new?candidate=`

폭 `max-w-4xl`(다른 폼과 같음). 숫자 칸은 글자만큼만 넓다(목표값 `w-40`, 기간 `w-32`).

### 4-1. 불러오기

- F1(후보 찾기)과 F2(지표 객체)를 **함께** 부른다. 둘 다 올 때까지 `Notice` "불러오고 있습니다."
- F1 실패 → 3-4와 같은 카드. F1에 그 후보가 없으면 후보 목록으로 `replace` + 한 번 안내 "이 결정은 이제 평가를 시작할 수 없어요."
- F2 실패 → 폼은 보이고 **지표 묶음만** 막는다(4-4 상태 7). F2가 빈 목록이면 같은 자리에 `ERROR_BOX` "지표로 쓸 데이터가 없어요. 운영 담당자에게 알려 주세요."(다시 시도 없음).

### 4-2. 구성 (위에서 아래)

1. 모바일만 뒤로 가기 링크 "후보 목록"(`BackToListLink` 모양, href `/new`).
2. `PageHead title="평가 시작"`. 오른쪽 컨트롤 없음(버튼은 폼 아래).
3. **고른 결정 카드** `section aria-label="고른 결정"` `mb-3 flex items-start justify-between gap-4 px-6 py-4 ${CARD}` (모바일 `flex-col gap-2 px-4 py-3.5`)
   - `text-xs FAINT tabular-nums` "고른 결정 · 12. 1. 오후 2:40 실행"
   - `mt-0.5 text-base font-bold` 결정 이름(`followUpActionTitle`)
   - `mt-0.5 line-clamp-2 text-sm text-[var(--muted)]` 요약(이름과 같으면 없음)
   - 오른쪽 `TEXT_BUTTON` 링크 "다른 결정 고르기" → `/new`(적은 글이 있으면 `beforeunload`가 아니라 앱 안 이동이므로 확인 없음. 팀장 확인 4번)
4. **폼 카드** `form` `${HERO} flex flex-col gap-8` 안에 묶음 세 개(4-3 ~ 4-5) + 아래 버튼 줄(4-6).

칸 한 줄은 기존 `FormField`(라벨 `sm:grid-cols-[9rem_1fr]`, 모바일은 라벨 위). 입력은 `INPUT_CLASS_NAME`, 여러 줄은 `INPUT_TEXTAREA_CLASS_NAME`, 묶음 제목 `FORM_SECTION_TITLE_CLASS_NAME`.

### 4-3. 묶음 1: 목표와 배경 (제목은 `sr-only` "목표와 배경")

| 칸 | 모양 | 규칙 |
| --- | --- | --- |
| 목표 * | textarea `rows={2}`, placeholder "예: 주말 예약을 다시 늘린다" | 앞뒤 공백 빼고 1~2000자 |
| 실행 배경 * | textarea `rows={3}`, placeholder "예: 11월 주말 예약이 지난해보다 20% 줄어 주말 가격을 내렸다" | 1~4000자 |

- 글자 수는 한도의 90%를 넘을 때만 칸 아래 오른쪽에 `text-xs FAINT tabular-nums` "1,850 / 2,000". 넘으면 `text-[var(--error)]` + 칸 `aria-invalid` + "2,000자까지 적을 수 있어요."
- 자동 생성 중에는 두 칸 `readOnly` + `opacity-60`(글은 그대로 보이고 고르기·복사는 됨).
- 자동 생성 뒤 목표·배경을 고치면 지표는 그대로 두고, 버튼 글자만 "다시 생성"으로 남는다(지표를 지우지 않음).

### 4-4. 묶음 2: 지표

머리 줄 `flex min-h-10 items-center justify-between gap-3`: 왼쪽 h3 "지표", 오른쪽 자동 생성 버튼.

**자동 생성 버튼**: `SECONDARY_BUTTON_CLASS_NAME` + 앞 `<Icon name="sparkles" className="size-4 text-[var(--brand)]" />`(모바일 `SMALL_BUTTON`, 아이콘 `size-3.5`).
글자: AI 결과가 없으면 "지표 자동 생성", 있으면 "다시 생성", 생성 중 "찾는 중"(아이콘 자리에 `AgentSpinner` brand색).
꺼짐은 `disabled`가 아니라 **`aria-disabled="true"` + 누름 무시 + `opacity-45`**(생성 중에 포커스가 버튼에 남게. 클래스: `aria-disabled:opacity-45 aria-disabled:shadow-none aria-disabled:cursor-default`).

지표 칸 상태 (시안 ④). 안내 글은 묶음 안 한 칸(`div aria-live="polite"`)에서 바뀐다. 오류만 `role="alert"`.

| # | 상태 | 버튼 | 머리 아래 |
| --- | --- | --- | --- |
| 1 | 처음, 목표·배경 중 빈 칸 있음 | 꺼짐, `aria-describedby`로 아래 문구 | 회색 칸 `rounded-[14px] bg-[var(--background)] px-4 py-3.5 text-sm text-[var(--muted)]`: "목표와 배경을 먼저 적어 주세요. 적고 나서 [지표 자동 생성]을 누르면 AI가 지표를 골라요." + `TEXT_BUTTON`(brand색) "직접 고르기" |
| 1' | 처음, 둘 다 채움 | 켜짐 | 같은 칸, 앞 문장 없이 "[지표 자동 생성]을 누르면 AI가 지표를 골라요." + "직접 고르기" |
| 2 | 생성 중 (F5, 최대 30초) | 꺼짐 "찾는 중" | 같은 회색 칸 `flex items-center gap-2` `role="status"`: `AgentSpinner` + "지표를 찾고 있어요. 몇 초 걸려요." 다른 칸(목표값·기간 등)은 그대로 쓸 수 있다 |
| 3 | 성공 | "다시 생성" | **지표 요약 칸**(4-4-1), 세부는 접힘 |
| 4 | 직원이 세부를 고침 | "다시 생성" | 요약 칸이 고친 값으로 바뀌고, 이유 제목이 "AI가 처음 고른 이유 (지표를 바꿨어요)" |
| 5 | 422 `follow_up_suggestion_not_found`, 또는 AI 값이 F2와 안 맞음 | "지표 자동 생성" 다시 켬 | `p role="status"` `rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]` "지표를 자동으로 찾지 못했어요. 직접 골라 주세요." + 세부 칸 펼침(빈 칸). 앞에 AI 결과가 있었으면 그 결과는 그대로 두고 안내만 |
| 6 | 503·502·504·시간 초과·네트워크 | 다시 켬 | `ERROR_BOX` `role="alert"` "지금은 자동 생성을 할 수 없어요. 잠시 뒤 다시 누르거나 직접 골라 주세요." 앞 상태(1 또는 3)는 그 아래 그대로 |
| 6' | 400 | 다시 켬 | `ERROR_BOX` "목표와 배경을 확인해 주세요. 중요 결정이 아니면 자동 생성을 할 수 없어요." |
| 6'' | 429 | 다시 켬(초 세기 동안 꺼짐) | `ERROR_BOX` 기존 `rateLimitText(seconds)` / `daily_quota_exceeded`면 `AGENT_QUOTA_TEXT` |
| 6''' | 403 | 꺼짐 | `ERROR_BOX` "평가 시작 기능이 아직 켜져 있지 않아요. 운영 담당자에게 알려 주세요." |
| — | 404 | — | 후보 목록으로 `replace` + 한 번 안내(3-4) |
| 7 | F2를 못 가져옴 | 꺼짐 | `ERROR_BOX flex items-center justify-between gap-3` "지표로 쓸 데이터 목록을 가져오지 못했어요." + `SMALL` "다시 시도"(F2만 다시) |

- "직접 고르기"를 누르면 상태 1이 세부 칸 펼침으로 바뀐다(요약 칸은 지표 대상을 고르기 전까지 없음).
- 다시 생성하면 지표는 새 값으로 바뀌고 세부 칸은 접힌다. 목표값·기간·주기는 4-5 규칙.

#### 4-4-1. 지표 요약 칸

`div` `rounded-[14px] bg-[var(--background)] px-[18px] py-4` (모바일 `px-4 py-3.5`)

- 위 줄 `flex items-start justify-between gap-3`
  - 왼쪽 `min-w-0`: 지표 이름 `text-[15px] font-bold` / 한 줄 요약 `mt-0.5 text-[13px] text-[var(--muted)]`(줄바꿈 허용, 말줄임 없음)
  - 오른쪽 `TEXT_BUTTON` "바꾸기" ↔ "접기", `aria-expanded`, `aria-controls="metric-editor"`
- 이유(AI 결과가 있을 때만) `mt-3 border-t border-[var(--line)]/60 pt-3`: h4 `text-xs font-semibold text-[var(--muted)]` "AI가 고른 이유" / p `mt-0.5 text-sm leading-relaxed` `line-clamp-3`. 3줄을 넘으면 `TEXT_BUTTON` "더 보기"(펼치면 "접기").

**한 줄 요약 규칙** (`metricSummaryText`, 순수 함수, 이름은 F2의 표시 이름):

`{대상}{세는 말} · {조건} · {기준} · 실행 전과 비교`

| 조각 | 규칙 | 예 |
| --- | --- | --- |
| 대상+세는 말 | 건수: `{대상} 건수` / 합계: `{대상} {속성} 합계` / 평균: `{대상} {속성} 평균` | "예약 건수", "예약 결제 금액 합계" |
| 조건 | 0개: 뺌. 1~2개: `{속성} = {값}`을 ", "로. 3개 이상: `조건 {n}개` | "요일 구분 = 주말" |
| 기준 | 기준 시각 있음: `{속성} 기준`. 없음: `지금 값` | "예약일 기준" |
| 비교 | `compareBefore`일 때만 | "실행 전과 비교" |

참값·거짓은 "예"/"아니오", `null`은 "비어 있음"으로 적는다.

#### 4-4-2. 세부 칸 (`id="metric-editor"`, `FollowUpMetricEditor` 새 부품)

요약 칸 바로 아래 `flex flex-col gap-4 pt-1`. 카드 안이므로 따로 상자를 두르지 않는다(입력칸이 회색이라 회색 상자 안에 넣으면 안 보임).

| 칸 | 모양 | 규칙 |
| --- | --- | --- |
| 지표 이름 * | input, placeholder "예: 주말 예약 건수", `maxLength=100` | 1~100자 |
| 대상 * | select(오른쪽 `chevron-down`) "대상 고르기" + F2 `objectTypes` | 바꾸면 값 속성·조건·기준 시각을 비운다(다른 객체의 속성이라서) |
| 세는 방법 | 칩 `Chip place="card"` 셋 `[건수] [합계] [평균]`, `fieldset` + `aria-labelledby` | 기본 건수 |
| 값 속성 * | select. 합계·평균일 때만 보인다 | 숫자 속성(`baseType` 숫자)만 |
| 조건 | 줄 목록 + `SMALL` "+ 조건 추가"(`plus` 아이콘 `size-3.5`) | 0~20개. 20개면 버튼 꺼짐 + 힌트 "조건은 20개까지예요." 0개면 힌트 "조건이 없으면 모든 건을 세요." |
| 기준 시각 | select, 첫 항목 "없음 (지금 값을 봐요)" | 날짜·시각 속성만 |
| 실행 전과 비교 | 라벨 없는 줄에 체크박스 `size-[18px] accent-[var(--brand)]` + "실행 전 같은 기간과 비교해요" (`min-h-11`) | 기준 시각이 없으면 꺼지고 해제, 힌트 "기준 시각을 고르면 쓸 수 있어요." |

- 고른 대상·속성에 `description`이 있으면 칸 아래 `FormField hint`로 보인다(12px muted). 없으면 없음.
- 조건 한 줄: 데스크톱 `grid grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)_32px] items-center gap-2` = 속성 select | `=`(`text-center font-bold text-[var(--muted)]`, `aria-hidden`) | 값 | `ICON_BUTTON` `x` `aria-label="조건 {n} 지우기"`.
  모바일 `grid-cols-[minmax(0,1fr)_32px]`: 속성 select가 한 줄 전체(`col-span-2`), 다음 줄 값 + 지우기. `=`는 숨김.
  select·값 칸 `aria-label="조건 {n} 속성"` / `"조건 {n} 값"`.
- 값 칸 모양은 속성 `baseType`에 따라: 숫자 → `inputMode="decimal"` 글 칸(숫자로 보냄), 참거짓 → select "예/아니오", 그 밖 → 글 칸(200자). 빈 값은 허용하지 않는다(칸 아래 "값을 적어 주세요."). `null` 조건은 화면에서 만들지 않는다(AI가 준 `null`은 "비어 있음"으로 그대로 보이고 보낼 수 있다).
- 조건을 추가하면 새 줄 속성 select로 포커스. 지우면 위 줄(없으면 "조건 추가" 버튼)로 포커스.

#### 4-4-3. 표시 이름이 없을 때 (테이블 이름)

F2 `label`·`displayName`이 비었거나 단델리온이 테이블 이름(`reservation_payments` 같은 영문 소문자·밑줄)을 넘긴 경우.

- 판별: `/^[a-z0-9_.]+$/` 이고 한글이 없으면 "표시 이름 없음"으로 본다(`isRawName`, 순수 함수). 속성은 `displayName`이 없으면 `name`을 쓰고 같은 규칙.
- select: 표시 이름이 있는 것을 먼저, 없는 것은 맨 아래 `<optgroup label="표시 이름 없음">`에 그대로 넣는다(가나다·abc 순 정렬은 하지 않고 F2 순서).
- 요약 칸·확인 창·상세 글에서는 그 이름을 그대로 쓴다(글 안이라 고정폭 글꼴로 바꾸지 않음).
- 단델리온에 표시 이름을 채워 달라고 요청하는 일은 팀장 확인 6번.

### 4-5. 묶음 3: 목표값과 관찰 (h3 "목표값과 관찰")

| 칸 | 모양 | 규칙 |
| --- | --- | --- |
| 목표값 | input `w-40 tabular-nums`, `inputMode="decimal"`, placeholder "선택", 힌트 "적으면 이 값에 닿았는지도 함께 봐요." | 비우면 `null`. 유한한 숫자 |
| 관찰 기간 * | `relative w-32` input + 안 오른쪽 단위 "일"(`INPUT_UNIT_CLASS_NAME`), `inputMode="numeric"` | 정수 1~365. 벗어나면 "1~365일로 적어 주세요." |
| 관찰 주기 | 칩 `[한 번] [매일] [매주]`, 힌트 "한 번 = 기간이 끝날 때만 봐요." | 기본 한 번(`none`). 매주인데 기간 7 미만이면 기간 칸 오류 "매주로 보려면 7일 이상으로 해 주세요." |

- **AI 태그**: AI가 채웠고 직원이 아직 안 고친 칸의 라벨 뒤에 `ml-1.5 inline-flex h-5 items-center gap-0.5 rounded-md bg-[var(--brand-soft)] px-1.5 text-[11px] font-semibold text-[var(--brand)] cursor-default` + `sparkles size-[11px]` + "AI". 화면 읽기용 글은 `sr-only` "AI가 채움". 직원이 고치면 사라진다(= 다시 생성해도 덮어쓰지 않는다는 표시).
- AI 채우기 규칙(ADR 9): AI 값이 `null`이 아니고 **그 칸을 직원이 한 번도 고치지 않았을 때만** 채운다. 직원이 지운 칸도 "고친 칸"이다.
- **관찰 끝 줄** (기간이 올바를 때만): `p aria-live="polite"` `rounded-[14px] bg-[var(--background)] px-4 py-3 text-sm`
  - "관찰은 결정을 실행한 12. 1. 오후 2:40부터 세요. **2026. 12. 31.**에 끝나요." (날짜 `font-bold tabular-nums`, 연도 포함)
  - 끝이 지금보다 앞이면 같은 칸을 `bg-[var(--warning-soft)] text-[var(--warning)]`로: "관찰 기간이 이미 지났어요. 시작하면 곧 평가해요."
  - 실행 시각이 없으면(후보 `executedAt` null) 줄째 숨긴다.

### 4-6. 아래 버튼 줄

폼 카드 안 맨 아래 `mt-8 flex items-center justify-end gap-2`(모바일 `flex-wrap`, 두 버튼 `flex-1`).

- 왼쪽 `p aria-live="polite"` `mr-auto text-[13px] text-[var(--muted)]`(모바일 `w-full`): 빠진 것이 있을 때만 "{칸 이름}, {칸 이름}을 채워 주세요." 앞 두 개만, 셋 이상이면 "… 외 {n}개".
  - 칸 이름: 목표, 실행 배경, 지표(대상을 아직 안 고름), 지표 이름, 값 속성, 조건 값, 관찰 기간.
- `SECONDARY` "취소" → 목록 `/follow-up`.
- `PRIMARY` "평가 시작": 빠진 것·오류가 있으면 `disabled`. 자동 생성 중에도 꺼짐. 누르면 확인 창(5절).

## 5. 확인 창 (폼·상세 공통)

기존 `ConfirmDialog`(`w-[min(26rem,calc(100vw-2rem))]`, `tone="primary"`). 새로 필요한 것: **`cancelLabel` 속성**(기본 "취소", 여기서는 "돌아가기").

- 제목 "평가를 시작할까요?"
- 본문 `dl` `grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm`: dt `text-[13px] font-semibold text-[var(--muted)]`, dd `font-semibold min-w-0 break-words`, 보조 줄 `block text-xs font-medium text-[var(--muted)]`.
  - 결정: 결정 이름
  - 지표: 지표 이름 / 보조 줄 한 줄 요약
  - 목표값: 숫자(`tabular-nums`). 없으면 줄째 뺌
  - 관찰: "30일 · 매주" / 보조 줄 "2026. 12. 31.에 끝나요"(지났으면 "기간이 이미 지나 곧 평가해요")
- 그 아래 `p role="note"` `rounded-xl bg-[var(--warning-soft)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--warning)]` "시작하면 soine에서 고치거나 지울 수 없어요."
- 버튼 `[돌아가기]` `SECONDARY` / `[평가 시작]` `PRIMARY`, 보내는 중 "시작하는 중"(두 버튼 꺼짐, Esc 막힘 — 지금 `ConfirmDialog` 그대로). 모바일은 두 버튼 `flex-1`.
- 열 때 포커스는 "돌아가기"(기본 첫 버튼. 실수로 Enter를 눌러 시작하지 않게).

응답별 (F3 폼 / F4 상세):

| 응답 | 화면 |
| --- | --- |
| 201·200 | 창 닫음. 폼은 `router.replace('/{service}/follow-up/{target.id}')`, 상세는 다시 읽기. 상세 위 성공 줄(6절) |
| 400 | 창 안 `ERROR_BOX` "입력한 내용을 단델리온이 받지 않았어요. 지표와 기간을 확인해 주세요." |
| 403 | 창 안 "평가 시작 기능이 아직 켜져 있지 않아요. 운영 담당자에게 알려 주세요." |
| 404 (F3) | 창 닫고 후보 목록으로 + 한 번 안내 |
| 404 (F4) | 창 닫고 상세를 "찾는 평가가 없어요." 상태로 |
| 409 `follow_up_exists` (F3) | 창 닫고 후보 목록으로 + 한 번 안내 |
| 409 `follow_up_not_startable` (F4) | 창 닫고 상세 위 노란 줄 "이미 시작했거나 시작할 수 없는 상태예요." + 상세 다시 읽기 |
| 409 `request_in_progress` | 창 안 "앞 요청을 처리하고 있어요. 잠시 뒤 다시 눌러 주세요." (같은 키) |
| 422 `idempotency_mismatch` | 창 안 "내용이 바뀌었어요. 다시 눌러 주세요." (새 키) |
| 429 | 창 안 `rateLimitText` (같은 키) |
| 5xx·시간 초과·네트워크 | 창 안 "보내지 못했어요. 다시 시도해 주세요." (같은 키) |

멱등 키 수명은 ADR 결정 5 그대로(폼 값을 하나라도 고치면 버림).

## 6. 상세 '등록됨' (`follow-up-detail.tsx`)

- `DetailHead actions`: `status === 'registered'`이고 범위가 있으면 `PRIMARY` "평가 시작". 다른 상태면 없음.
- 확인 창 5절과 같다. 지표는 `target.metric`에서 이름(`label`)과 한 줄 요약을 만든다. `metric`에는 객체 id(UUID)·속성 이름만 있으므로
  상세는 A9와 **함께 F2를 불러** 표시 이름으로 바꾼다. F2가 실패하거나 맞는 이름이 없으면 한 줄 요약을 빼고 지표 이름만 보인다(UUID를 화면에 내지 않음).
  관찰 끝은 `actionLog.executedAt + observationDays`.
- 시트 '평가' 묶음에 **지표** 칸을 더한다: `InfoItem label="지표" className="col-span-2"` 값 = 지표 이름, `sub` = 한 줄 요약. (시작 전에 무엇을 재는지 볼 수 있어야 확인 창 문구가 뜻이 있다.)
- 제목은 `followUpActionTitle`(지금 `actionType`부터 봄).
- **성공 줄**(폼에서 왔거나 여기서 시작): `DetailHead` 위 `mb-4 flex items-center justify-between gap-3 rounded-xl bg-[var(--success-soft)] px-4 py-3 text-sm text-[var(--success)]` `role="status"` "평가를 시작했어요. 관찰이 끝나면 단델리온이 평가해요." + 닫기 `ICON_BUTTON` `x` `size-7 text-[var(--success)]` `aria-label="안내 닫기"`. 새로 고침하면 없다.
- 409 안내 줄은 같은 자리, `warning-soft`/`warning` 색.

## 7. 접근성

- 후보 표 `caption sr-only`, 마지막 열 머리 `sr-only` "고르기". 행 링크 글자는 결정 이름(읽을 때 "주말 콘셉트 가격 내리기, 링크").
- 폼 칸은 모두 `label`과 이어진다. 칩 묶음 `fieldset aria-labelledby`, 칩 `aria-pressed`. 필수 `*`은 `aria-hidden`이고 칸에 `required`(또는 `aria-required`).
- 칸 오류: `aria-invalid="true"` + `aria-describedby`로 아래 `text-xs text-[var(--error)]`.
- 바꾸기·접기 `aria-expanded` + `aria-controls`. 이유 "더 보기"도 같다.
- 자동 생성: 버튼은 `aria-disabled`라 포커스가 남는다. 시작 때 polite "지표를 찾고 있어요.", 성공 때 polite "지표를 골랐어요. {이름}. {한 줄 요약}", 422 polite, 오류는 `role="alert"`. 포커스는 옮기지 않는다.
- 아이콘만 있는 버튼: 조건 지우기 "조건 {n} 지우기", 성공 줄 닫기 "안내 닫기".
- 색만으로 구분하지 않는다: AI 태그는 글자 "AI", 경고·오류는 문구, 꺼진 이유는 글로("목표와 배경을 먼저 적어 주세요.", 아래 버튼 줄 빠진 칸).
- 키보드만으로: 후보 행(Tab·Enter) → 목표 → 배경 → 자동 생성 → 바꾸기 → 세부 칸 → 목표값 → 기간 → 주기 → 취소 → 평가 시작 → 확인 창(돌아가기 포커스) 끝까지.
- 클릭되는 것(행, 칩, 버튼, 글자 버튼, 체크박스 라벨, select)은 `cursor-pointer` + 호버. 꺼진 것은 `cursor-default`.
- 움직임 줄이기 설정이면 도는 원이 멈춘다(`AgentSpinner` 그대로).

## 8. 반응형

| | 데스크톱(`md` 이상) | 모바일(`md` 미만, 좌우 16px) |
| --- | --- | --- |
| 목록 버튼 | 제목 줄 오른쪽 | 제목 아래 줄, 글자 폭 |
| 후보 | 표 | 카드 줄 |
| 뒤로 가기 | 사이드 메뉴 | 제목 위 링크("후속 평가" / "후보 목록") |
| 고른 결정 카드 | 오른쪽에 "다른 결정 고르기" | 글 아래 줄 |
| 폼 칸 | 라벨 왼쪽 9rem(`sm` 이상) | 라벨 위 |
| 자동 생성 버튼 | `SECONDARY` 40px | `SMALL` 32px |
| 조건 줄 | 한 줄 4칸 | 속성 한 줄 / 값 + 지우기 한 줄 |
| 버튼 줄·확인 창 버튼 | 오른쪽 정렬 | 반씩 |

가로 스크롤 없음. 긴 결정 이름은 표·카드에서 말줄임, 폼·확인 창에서는 줄바꿈(`break-words`).

## 9. 다크 모드

새 색 없음. 카드 `--surface`, 요약 칸·관찰 끝 줄·입력칸 `--background`, AI 태그 `--brand-soft`/`--brand`, 경고 `--warning-soft`/`--warning`, 오류 `--error-soft`/`--error`, 성공 줄 `--success-soft`/`--success`, 주 버튼 글자 `--on-accent`, 확인 창 그림자 `--shadow-pop`, 뒤 막 `--backdrop`. 시안 `#dark`로 확인.

## 10. 쓸 부품·새로 필요한 것

- 기존: `PageHead`, `BackToListLink`, `Notice`, `ErrorNotice`, `Chip`, `FormField`, `ConfirmDialog`, `DetailHead`, `InfoItem`, `AgentSpinner`, `Icon`(`sparkles`·`chevron-right`·`chevron-down`·`plus`·`x`·`arrow-left` 모두 있음),
  `PRIMARY`/`SECONDARY`/`SMALL`/`TEXT_BUTTON`/`ICON_BUTTON`, `INPUT_CLASS_NAME`/`INPUT_TEXTAREA_CLASS_NAME`/`INPUT_UNIT_CLASS_NAME`, `ERROR_BOX_CLASS_NAME`, `HERO`/`CARD`/`FAINT`/`FOCUS`, `EMPTY_VALUE`, `rateLimitText`.
- 고침: `ConfirmDialog`에 `cancelLabel?: string`(기본 "취소").
- 새 부품: `FollowUpCandidates`(후보 화면), `FollowUpStartForm`(폼), `FollowUpMetricEditor`(세부 칸), `FollowUpStartDialog`(확인 창 본문 + 응답 처리, 폼·상세 공통).
- 새 순수 함수(`lib/agent-follow-up-start.ts`, `node --test`): `followUpActionTitle`, `metricSummaryText`, `isRawName`, `observationEnd`, `missingFields`, AI 채우기(`applySuggestion(form, touched, suggestion, objects)`).
- 새 아이콘 없음.

## 11. 개발 작업 목록과 수락 기준

1. 목록 [평가 대상 후보]. 수락: 범위 없으면 링크가 DOM에 없음. `/me` 실패면 보임. 목록·상세 이름이 한글 표시 이름 → 요약 → 액션 이름 순.
2. 후보 화면. 수락: 3절 표·카드·상태 7가지. 요약이 이름과 같으면 `-`. 영문 액션 이름은 고정폭. 행 누르면 `?candidate=`로 가고 뒤로 가기로 돌아옴. 한 번 안내는 새로 고침하면 사라짐.
3. 폼 틀·목표·배경·관찰. 수락: 4-2·4-3·4-5. 글자 수 90%부터 셈, 넘으면 오류. 기간 1~365, 매주 7일 이상. 관찰 끝 날짜(지났으면 노란 줄). 빠진 칸 문구와 [평가 시작] 꺼짐이 맞음.
4. 지표 자동 생성. 수락: 4-4 상태 1~7이 시안 ④와 같음. 생성 중 포커스가 버튼에 남고 목표·배경이 읽기 전용. 두 번 눌러도 요청 하나. 직원이 고친 목표값·기간·주기는 다시 생성해도 그대로, 안 고친 칸만 AI 태그.
5. 지표 세부 칸. 수락: 4-4-2. 합계·평균에서 숫자 속성만, 기준 시각은 날짜·시각만, 기준 시각 없으면 비교 꺼짐. 대상을 바꾸면 속성·조건·기준 시각이 비워짐. 조건 20개 한도, 추가·삭제 뒤 포커스. 표시 이름 없는 객체·속성은 `optgroup` "표시 이름 없음".
6. 확인 창·시작. 수락: 5절 응답 표 전부. 열 때 포커스 "돌아가기". 같은 키 / 새 키 규칙(ADR 결정 5). 성공하면 상세로 `replace`, 뒤로 가기로 폼에 안 돌아옴.
7. 상세 '등록됨'. 수락: 등록됨에서만 버튼. 지표 칸이 시트에 보임. 성공 줄·409 줄. 성공 뒤 배지가 '관찰 중'.
8. 접근성·반응형·다크. 수락: 7·8·9절. 375에서 가로 스크롤 없음. 키보드만으로 후보 고르기부터 시작까지.
9. 확인: 1440·1024·375, 라이트·다크에서 시안과 비교(팀장이 화면 확인). 시험용 후보 1건으로 실제 시작.

## 12. 팀장에게 확인할 것

1. **목록 버튼 이름**: 지시대로 "평가 대상 후보"로 했다(ADR 9절·Issue는 "평가 시작"). **추천: "평가 대상 후보" 유지.** 누르면 바로 시작되지 않고 후보를 보는 것이라 이름이 맞다. ADR·Issue 문구를 맞춰 고쳐야 한다.
2. **관찰 주기 이름**: 지시는 "없음/매일/매주"인데 지금 상세는 `none`을 "한 번"으로 보인다. **추천: "한 번/매일/매주" + 힌트 "한 번 = 기간이 끝날 때만 봐요."** "없음"은 관찰을 안 하는 것처럼 읽힌다. 상세와 같은 말을 쓴다.
3. **목록 버튼 옆 후보 건수**: 목록 화면에서 F1을 불러 "평가 대상 후보 5"처럼 보일 수 있다. **추천: 1차는 두지 않는다.** 목록마다 단델리온 호출이 하나 늘고, 0건이면 쓸모없는 숫자다.
4. **적은 글이 있을 때 "다른 결정 고르기"·"취소"**(앱 안 이동): ADR은 브라우저 `beforeunload`만. **추천: 그대로(확인 없음).** 목표·배경은 짧은 글이고, 확인 창이 늘면 흐름이 무거워진다. 잃어버린다는 의견이 나오면 그때 "적은 내용이 지워져요" 확인을 더한다.
5. **조건 값 `null`(비어 있음)을 직원이 만들 수 있게 할지**. **추천: 화면에서는 만들지 않는다**(AI가 준 것만 유지). "비어 있음" 뜻이 직원에게 헷갈린다.
6. **표시 이름 없는 객체·속성**: 화면은 테이블 이름을 그대로 보이고 "표시 이름 없음" 묶음으로 뒤에 둔다. **추천: 단델리온에 metric-objects의 `label`·`display_name`을 모두 채워 달라고 요청**(직원이 `reservation_payments`를 보고 고르기 어렵다). 받기 전까지는 이 처리로 출시.
7. **AI 태그**: 직원이 아직 안 고친 칸 표시. **추천: 둔다.** "다시 생성하면 이 칸이 바뀐다"를 알려 주는 유일한 표시다. 지표 세부 칸에는 달지 않는다(지표는 늘 AI 값으로 바뀌므로).
8. **상세 시트에 '지표' 칸 추가**: 지금 상세에는 무엇을 재는지가 없다. **추천: 더한다**(등록됨에서 시작하기 전에 확인해야 하므로). 이번 작업 범위에 넣어도 되는지 확인.
   이름을 풀려면 상세에서 F2를 한 번 더 부른다(6절). 호출을 늘리기 싫으면 지표 이름(`label`)만 보이는 쪽도 된다.
