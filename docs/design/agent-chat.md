# 에이전트 대화·후속 평가 화면 명세

> **2026-12-01 바뀜(사용자 결정)**: 대화 목록(데스크톱 왼쪽 목록, 모바일 목록 시트)을 없앴다. 단델리온에 대화 삭제 기능이 없어서다.
> 화면에는 지금 대화와 [새 대화]만 남는다. 아래 목록 관련 절은 기록용이며, 지난 대화는 주소(`?c=`)로만 열린다.

범위: `/choidolsang/agent`, `/goodplace/agent`, `/choidolsang/follow-up`, `/goodplace/follow-up` (두 서비스 같은 화면, 예시는 초이돌상).
시안: `agent-chat.html` (주소 끝 `#dark`로 다크, `#a` 대화 · `#b` 상태 · `#c` 후속 평가 · `#d` 모바일로 나눠 보기).
캡처: `preview/에이전트-대화-라이트.png`, `preview/에이전트-대화-다크.png`, `preview/에이전트-상태.png`, `preview/에이전트-모바일.png`, `preview/에이전트-모바일-다크.png`.
따르는 규칙: `goodplace-style-guide.md`(카드·버튼·배지·셸), `backoffice-theme.md`(다크), `backoffice-guide.md` 4절(마크다운 모양).
색·그림자는 `globals.css` 토큰과 그 투명도만. 화면 코드에 `dark:` 클래스를 쓰지 않는다.
이벤트 이름·필드·API·오류 코드는 기획팀 `docs/adr/ADR-0021-단델리온-에이전트-대화창.md`(승인)를 따른다. 여기 적은 필드 이름은 화면에 필요한 값의 자리 표시이고, ADR과 다른 곳은 16절·17절에 적었다.


> **2026-12-01 사용자 확정**: 이 문서의 결정 항목은 모두 추천안대로 간다. 단델리온 명세 반영(ADR-0021 결정 9-1)에 따라 개발 때 아래를 따른다.
> - 초이돌상 예약 취소는 사유를 저장하지 않으므로 승인 카드에 "취소 사유" 줄을 두지 않는다(시안에서 뺐다).
> - 승인 카드의 "이전 값 → 새 값"은 단델리온이 `target`·`changes`·`irreversible`을 보내 줄 때 그린다. 그 전에는 `recommendation` 문장과 `parameters`(표시 이름 그대로)를 보여 주고, "되돌릴 수 없음" 표시는 액션 이름으로 정한 목록(예약 취소, 콘셉트 삭제)에만 붙인다.
> - 끊김 판단은 30초다. 10분마다 오는 `stream_closed`는 띠를 띄우지 않고 조용히 다시 붙는다.

## 0. 이 화면이 답하는 질문

- 대화: "단델리온이 지금 무엇을 하고 있고, **내가 승인해야 할 변경이 있나? 승인하면 정확히 무엇이 바뀌나?**"
- 후속 평가: "단델리온이 처리한 일 가운데 **다시 봐야 할 것은 무엇이고, 왜 그런가?**"

그래서 대화 화면에서 가장 큰 무게는 승인 카드가 가진다(선 있는 카드, 대기 중 주황 막대, 금액 굵게, 되돌릴 수 없음 태그·주의 상자).
진행 문구·조회 표는 작고 회색으로 둔다.

## 1. 대화 화면 구성 (데스크톱 768 이상)

셸(헤더·사이드 메뉴)은 그대로. 본문 `main`은 **페이지 스크롤 없이 화면 높이를 채운다**:
`flex h-[calc(100dvh-4rem)] flex-col p-4 md:px-8 md:pt-2 md:pb-8` (헤더 64px 제외). 대화 기록만 안에서 스크롤된다.

위에서부터:

1. **제목 줄** `PageHead title="에이전트"` (도움말 버튼 그대로). 오른쪽 `SECONDARY` "새 대화" + 앞 `plus size-4`.
   한 화면의 주 버튼은 승인 카드·보내기 쪽이라 새 대화는 보조.
2. **두 열** `flex min-h-0 flex-1 gap-4`
   - 왼쪽 **대화 목록** `nav aria-label="이전 대화"`, `w-[272px] shrink-0 CARD flex flex-col overflow-hidden` (2절)
   - 오른쪽 **지금 대화** `section` `flex min-w-0 flex-1 flex-col overflow-hidden rounded-[20px] bg-[var(--surface)]`
     - 머리 `h-14 flex items-center px-6 border-b border-[var(--line)]/60`: 대화 제목 `h3 text-[15px] font-bold truncate` + 시작 시각 `ml-2 text-xs FAINT tabular-nums`. 버튼 없음.
     - 연결 띠 자리(6절, 끊겼을 때만)
     - 기록 `div role="log"` `min-h-0 flex-1 overflow-y-auto`. 안쪽 `mx-auto max-w-[760px] px-6 pt-6 pb-7 flex flex-col gap-5`
     - 입력칸 `border-t border-[var(--line)]/60 px-4 pt-3 pb-3.5`, 안쪽 `mx-auto max-w-[760px]` (5절)

1024처럼 좁은 데스크톱에서도 같다(대화 카드가 줄어들 뿐). 대화 목록을 접는 버튼은 두지 않는다(팀장 확인 7번).

## 2. 대화 목록

- 묶음 머리: 오늘 / 어제 / 지난 7일 / 이전. `h3 px-2.5 mt-3.5 mb-1 text-xs font-semibold text-[var(--muted)]`. 빈 묶음은 머리째 숨김.
- 줄 `Link` `flex flex-col gap-0.5 rounded-xl px-2.5 py-[9px] cursor-pointer transition hover:bg-[var(--background)]/60` + FOCUS
  - 제목 `text-sm font-semibold truncate` (첫 질문 또는 단델리온이 붙인 제목)
  - 아래 줄 `text-xs FAINT tabular-nums`: 시각(오늘·어제는 '오후 2:31', 그 전은 '11월 27일')
  - 지금 대화: `bg-[var(--background)]` + 제목 `font-bold` + `aria-current="page"`
  - **승인 대기**가 남은 대화: 시각 앞 사유 태그 모양 `REASON_TAG`(주황) "승인 대기", 높이 20px·11px.
  - **진행 중**인 대화: 시각 앞 `text-[var(--brand)] font-semibold` 작은 도는 원(10px) + "진행 중". 글자가 있어 색만으로 구분하지 않는다.
- 아래 `TEXT_BUTTON` "이전 대화 더 보기"(다음 묶음을 더 불러옴, 없으면 숨김).
- 상태: 불러오는 중 "불러오고 있습니다."(카드 안 가운데 13px muted), 없음 "아직 대화가 없어요.", 실패 `role="alert"` 빨간 글자 + `SMALL` "다시 시도".
- 이름 바꾸기·지우기 메뉴(⋮)는 1차에 두지 않는다(팀장 확인 5번).

## 3. 대화 기록 안 (이벤트별 모양)

한 차례 = 내 질문 말풍선 + 단델리온 묶음. 묶음 안 이벤트는 `flex flex-col gap-3`로 들어온 순서대로 쌓는다.

| 이벤트 | 모양 |
| --- | --- |
| 내 질문 | 오른쪽 `self-end max-w-[78%] rounded-[18px] rounded-br-md bg-[var(--background)] px-3.5 py-2.5 text-[15px] leading-6 whitespace-pre-wrap`. 보낸 시각은 두지 않는다(목록·머리에 있음) |
| 단델리온 이름 줄 | `flex items-center gap-2 text-[13px] font-bold`: 원 `size-7 rounded-full bg-[var(--brand-soft)] text-[var(--brand-strong)]` 안 `bot size-4` + "단델리온". 차례마다 한 번 |
| `status` | `flex items-center gap-2 text-[13px] font-semibold text-[var(--muted)]` + 도는 원 14px(`text-[var(--brand)]`). **한 줄만 둔다.** 새 status가 오면 글자를 바꾸고, 다른 이벤트가 오면 그 아래로 내려가 계속 맨 끝에 있다. `done`·`error`가 오면 지운다 |
| `query` | 접히는 칸, 기본 **접힘**. 틀 `rounded-[14px] bg-[var(--background)]`. 머리 `button` `h-11 w-full flex items-center gap-2 pl-3.5 pr-2.5 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--line)]/60 rounded-[14px]` = `table size-4` + **조회 이름**(foreground 700) + " · 3건" + 끝에 `chevron-down`(펼치면 180도). 펼친 몸 `px-3.5 pb-3`: 조회 조건 한 줄(12px muted), 흰 칸 `rounded-[10px] bg-[var(--surface)] overflow-x-auto` 안 표(th 12px muted 34px, td 13px `py-2 px-3`, 번호 열 mono 12px muted, 금액 오른쪽 정렬 `tabular-nums`). 20줄까지만 보이고 아래 FAINT "외 108건"(+ 그 목록 화면 링크가 있으면 링크). 0건이면 화살표 없이 머리 한 줄(누를 수 없음) |
| `clarification` | 질문 `text-[15px] leading-[26px]`(마크다운) + 보기 `fieldset aria-label` 안 칩 `chipClassName(false, 'card')` 여러 개 `flex flex-wrap gap-2` + 아래 FAINT 12px "다른 답은 아래 입력칸에 적어 주세요." 누르면 그 값을 내 말풍선으로 보내고, 보기는 모두 `disabled`, 고른 것만 눌림(`aria-pressed="true"`, 어두운 칩). 입력칸으로 직접 답해도 같다(보기 모두 막힘, 눌림 없음) |
| `action_request` | 승인 카드(4절) |
| `answer` | 마크다운. `GuideProse`와 같은 규칙에 크기만 대화용 `text-[15px] leading-[26px]`, 블록 사이 `mt-2.5`. 표는 회색 칸 `rounded-[14px] bg-[var(--background)] px-3.5 py-1 overflow-x-auto`, 굵게·점 목록·번호 목록(번호 원)·링크 그대로. 스트리밍 중에는 글자가 이어 붙는다(커서 깜빡임 없음). 끝나면 아래 `ICON_BUTTON` `copy`(`aria-label="답 복사"`, FAINT). 앱 안 주소 링크는 `Link`, 밖은 새 탭 |
| `error` | 그 차례 끝에 `ERROR_BOX`(`role="alert"`) "답을 만들지 못했어요. 잠시 뒤 다시 해 주세요." + 오른쪽 `SMALL` "다시 시도"(같은 질문을 다시 보냄) |
| `done` | 보이는 것 없음. status 줄을 지우고 입력칸을 연다 |

- 마크다운에서 HTML은 막는다(설명서 렌더러와 같음). 코드 글꼴(`` ` ``)은 설명서처럼 태그 모양.
- 기록은 새 이벤트가 오면 **맨 아래에 있을 때만** 따라 내려간다. 사용자가 위로 올려 읽는 중이면 따라가지 않고, 기록 오른쪽 아래에 `SMALL` "새 내용 ↓" 버튼(누르면 맨 아래로)을 띄운다.
- 이전 대화를 열면 맨 아래부터 보인다.

## 4. 승인 카드 (`action_request`)

돈·데이터가 바뀌는 곳이라 대화 안에서 유일하게 **선 있는 카드**로 둔다(흰 대화 카드 안의 폼과 같은 무게).

틀: `section aria-labelledby` `flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-[18px] pt-4 pb-[18px]`.
대기 중에만 `shadow-(--shadow-xs)`. 왼쪽 색 막대는 쓰지 않는다(2026-12-01 사용자 결정, 백오피스 전체에서 없앰).

위에서부터:

1. **상태 줄** `flex flex-wrap items-center gap-2`: 상태 배지(`StatusBadge`) + (대기 중) 되돌림 태그 + (처리 뒤) FAINT 12px "최범석 승인 · 오후 2:34".
2. **동작 이름** `h4 text-[17px] font-extrabold` (`tabIndex={-1}`, 포커스 받는 곳). 예: "예약 취소·환불", "문의 기록 추가".
3. **대상 한 줄** 13px muted: 대상 링크(`font-semibold text-[var(--brand)] hover:underline`, 예 "예약 VQR8GVCP") · 고객 · 일시.
4. **바뀌는 것** `dl` 회색 칸 `rounded-[14px] bg-[var(--background)] px-4 py-0.5`, 줄 `grid grid-cols-[96px_1fr] gap-3 py-2.5 border-b border-[var(--line)]/60 last:border-b-0`.
   - dt 13px 600 muted, dd 15px 600.
   - 상태처럼 바뀌는 값: `이전 값(muted 500) → 새 값` — 화살표는 새 아이콘 `arrow-right size-3.5 FAINT`, 화면 읽기용 `aria-label` 대신 dd 안 `sr-only` "에서 … 으로"로 읽힌다.
   - 금액: `font-extrabold tabular-nums`. 아래 보조 설명은 `block text-xs font-medium FAINT`("받은 예약금 50,000원 전액").
   - 한 카드에 줄 1~4개. 무엇을 보여 줄지는 액션 종류마다 기획팀이 정한다(팀장 확인 2번).
5. **주의 상자**(되돌릴 수 없는 동작만) 설명서와 같은 `> [!WARNING]` 모양: `rounded-[14px] bg-[var(--warning-soft)] px-4 py-3 text-sm`, 첫 줄 "주의" `text-[13px] font-extrabold text-[var(--warning)]`, `role="note"`. 문구 예: "승인하면 바로 환불돼요. 취소와 환불은 되돌릴 수 없어요."
6. **버튼 줄**(대기 중에만) `flex justify-end gap-2`: `SECONDARY` "거절" → 주 버튼.
   - 되돌릴 수 있는 동작: `PRIMARY` "승인".
   - 되돌릴 수 없는 동작: `DANGER_PRIMARY` + 동작 이름을 넣은 글자 "취소·환불 승인"(무엇을 누르는지 버튼만 읽어도 알게).

### 되돌림 표시 (기획 이슈의 '되돌림' 열 기준)

| 되돌림 | 태그 | 주의 상자 | 주 버튼 |
| --- | --- | --- | --- |
| 가능 (문의 수정·기록 추가 등) | 없음 | 없음 | `PRIMARY` "승인" |
| 반쯤 안 됨 (문의에서 예약 만들기) | 주황 태그 "일부 되돌릴 수 없음" | 있음, 무엇이 안 되돌려지는지 한 줄 | `DANGER_PRIMARY` "예약 만들기 승인" |
| 안 됨 (업무 완료, 취소환불, 컨셉 숨김 삭제) | 주황 태그 "되돌릴 수 없음" | 있음 | `DANGER_PRIMARY` "○○ 승인" |

태그는 `REASON_TAG`(누를 수 없음, 점 없음). 색과 글자가 함께 있어 색만으로 구분하지 않는다.

### 상태

| 상태 | 배지 (톤) | 카드 안 |
| --- | --- | --- |
| 승인 대기 | "승인 대기" (`idle` 주황) | 주황 막대, 주의 상자, 버튼 |
| 보내는 중 | 그대로 | 두 버튼 `disabled`, 누른 쪽 글자 "승인하는 중…"/"거절하는 중…" + 도는 원, 카드 `aria-busy="true"`. 응답 전까지 다시 누를 수 없다 |
| 승인됨(실행 중) | "승인됨" (`active` 파랑) + 누가·언제 | 버튼·주의 상자 없앰, 아래 status 모양 "실행하는 중…" |
| 실행됨 | "실행됨" (`done` 초록) + 누가·언제 | 아래 결과 줄(7절) |
| 거절됨 | "거절됨" (`muted`) + 누가·언제 | 13px muted "실행하지 않았어요. 데이터는 그대로예요." |
| 실패 | "실패" (`negative`) + 누가·언제 | `ERROR_BOX`(`role="alert"`) "**실행하지 못했어요.** {이유} 데이터는 바뀌지 않았어요." + 결과 줄 "지금 상태를 확인해 보세요." + 대상 보기. 다시 하기 버튼은 두지 않는다(단델리온이 다시 제안) |
| 처리 안 됨 (중지·`expired`) | "처리 안 됨" (`muted`) | "대화를 중지해서 실행하지 않았어요. 다시 하려면 새로 요청해 주세요." 바뀌는 것 칸은 지운다 |

- 처리 뒤에는 막대·버튼이 없어지고 **바뀌는 것 칸은 남긴다**(무엇이 바뀌었는지 기록). 거절·실패는 dd 글자를 muted로 낮춘다.
- 승인·거절 요청이 실패하면(네트워크 등) 버튼을 다시 열고 카드 아래 `ERROR_BOX` "보내지 못했어요. 다시 눌러 주세요."
- 다른 탭·다른 직원이 먼저 처리해 서버가 이미 처리됨을 돌려주면, 그 결과 상태로 바꾸고 누가 처리했는지 보인다.
- 거절할 때 사유 입력은 두지 않는다(팀장 확인 3번). 거절 뒤 단델리온이 이어서 답할 수 있다.

## 5. 입력칸

- 바깥 `flex items-end gap-2 rounded-2xl border border-transparent bg-[var(--background)] py-1.5 pr-1.5 pl-4 focus-within:border-[var(--brand)] focus-within:bg-[var(--surface)]`.
- `textarea` `aria-label="질문"` `rows=1`, 글이 늘면 6줄(154px)까지 높이가 늘고 그 뒤 안에서 스크롤. `text-[15px] leading-[22px] py-[9px] bg-transparent outline-none resize-none`.
  - 자리 글자: 기본 "예약·문의·컨셉에 대해 물어보세요"(굿플레이스 "매물·미팅·계약에 대해 물어보세요").
- **보내기** 아이콘 버튼 `size-10 rounded-xl` 주 버튼 색(`bg-[var(--brand)] text-[var(--on-accent)] shadow-(--shadow-fill)` + 호버 `brand-hover`/`shadow-fill-hover`), `arrow-up size-[18px]`, `aria-label="보내기"`. 글이 비면 `disabled`.
- **실행 중**: 보내기 자리에 `SECONDARY` "중지" + 앞 새 아이콘 `stop size-4`. 입력칸에는 계속 적을 수 있고(다음 질문 준비), Enter는 보내지 않는다. 자리 글자 "답이 끝나면 보낼 수 있어요".
- **승인 대기**: 입력칸·보내기 `disabled`(바깥 `opacity-60`), 자리 글자 "위 요청을 승인하거나 거절하면 이어서 물어볼 수 있어요"(모바일 "승인·거절 뒤에 물어볼 수 있어요").
- 아래 안내 줄 `mt-1.5 flex justify-between px-1 text-xs FAINT`:
  - 데스크톱 오른쪽 "Enter 보내기 · Shift+Enter 줄바꿈"(키 이름 `font-semibold text-[var(--muted)]`). 모바일은 숨김.
  - 실행 중 왼쪽 `font-semibold text-[var(--muted)]` "중지해도 이미 실행된 변경은 되돌아가지 않아요."
- 입력칸 바로 위 안내 띠(있을 때만) `mb-2 rounded-[10px] px-3 py-2 text-[13px] font-semibold`, `role="status"`:
  - 429: `bg-[var(--warning-soft)] text-[var(--warning)]` "요청이 많아요. 28초 뒤에 다시 보내 주세요." `Retry-After`가 있으면 초를 세고 그동안 보내기 `disabled`, 끝나면 띠가 사라진다. 없으면 "잠시 뒤에 다시 보내 주세요."(보내기는 열어 둔다)
  - 409: `bg-[var(--brand-soft)] text-[var(--brand-strong)]` "앞 질문이 끝나면 보내 주세요." 다음에 보내기를 누르거나 앞 질문이 끝나면 사라진다.
  - 둘 다 **적은 글은 입력칸에 그대로 남긴다.** 말풍선도 만들지 않는다.
- 새 대화 첫 질문을 보내면 서버가 만든 대화 id로 주소를 바꾸고(`router.replace`), 목록 맨 위에 그 대화가 생긴다.

## 6. 끊김·오류·중지

| 경우 | 보이는 곳 | 모양·문구 |
| --- | --- | --- |
| 연결이 끊김 → 다시 붙는 중 | 대화 카드 머리 바로 아래 띠 `mx-4 mt-3 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold` | 주황(`warning-soft`/`warning`) + 도는 원 "연결이 끊겨 다시 연결하는 중이에요…" `role="status"`. 기록·입력칸 그대로 |
| 다시 붙음 | 같은 띠 | 초록(`success-soft`/`success`) + `check` "다시 연결됐어요." 3초 뒤 사라짐 |
| 다시 붙기 다 실패 (ADR-0021 4-3: 1·2·4·8·15초 간격 최대 6번) | 같은 띠 | 빨강(`error-soft`/`error`) "연결하지 못했어요. 인터넷 연결을 확인해 주세요." + 오른쪽 `SMALL` "다시 연결", `role="alert"`. 다시 붙는 중 띠는 첫 시도부터 보인다 |
| `error` 이벤트, 5xx | 그 차례 끝 | 3절 `error` |
| 429 / 409 | 입력칸 위 | 5절 |
| 503 `agent_auth_failed`(단델리온 401) · 503 `agent_unavailable`(키 없음) | 대화 카드 전체를 바꿈 | 가운데 회색 원 `bot` + `h3 text-[17px] font-extrabold` "지금은 에이전트를 쓸 수 없어요" + 14px muted "잠시 뒤에 다시 열어 주세요. 계속되면 운영 담당자에게 알려 주세요." `role="alert"`. 입력칸 숨김. 대화 목록은 보이면 보이는 대로 둔다. 키·서명 같은 원인은 화면에 쓰지 않는다 |
| soine 로그인 만료(관리자 세션 401) | 지금처럼 | 기존 세션 만료 흐름(로그인 화면). 단델리온 401은 백엔드가 503으로 바꿔 주므로 섞이지 않는다 |
| 403 `agent_forbidden` | 그 차례 끝 `ERROR_BOX` | "이 작업을 할 권한이 없어요." |
| 404 `agent_not_found` (대화) | 대화 카드 안 `Notice` | "찾는 대화가 없어요." (9절) |
| 409 `agent_conflict` (이미 처리된 승인) | 승인 카드 | 버튼을 막은 채 스트림에 다시 붙어 받은 상태로 그린다. 따로 문구 없음 |
| 400 `agent_invalid_request` | 입력칸 위 띠(빨강) | "질문을 보낼 수 없어요. 내용을 확인해 주세요." 적은 글 유지 |
| 502·504 `agent_upstream_error`·`agent_timeout` | 그 차례 끝 | 3절 `error`와 같음 |

- **중지**: 확인 창 없이 바로 멈춘다(입력칸 아래 안내가 늘 보이므로). 멈추면 status 줄을 지우고, 그 차례 끝에 13px muted 한 줄:
  - 이번 차례에 실행된 액션이 있으면 "중지했어요. 이미 실행된 {동작 이름}은 그대로 남아 있어요."
  - 없으면 "중지했어요."
  - 대기 중 승인 카드가 있었다면 '처리 안 됨'으로 바뀐다(팀장 확인 4번).
- Esc로 중지하지 않는다(실수로 멈추지 않게).

## 7. 승인 뒤 데이터가 바뀐 것을 보여 주는 법

- '실행됨' 카드 아래 결과 줄 `flex items-center justify-between gap-3 border-t border-[var(--line)]/60 pt-3 text-sm`:
  왼쪽 "예약 상태가 바뀌었어요. 예약 화면에 바로 보여요." 오른쪽 `ROW_ACTION` "예약 보기 ›"(그 대상 상세 주소).
  여러 대상이 바뀌면 버튼 대신 대상마다 링크 한 줄씩(최대 3개, 나머지 "외 N건").
- 링크는 **같은 탭** `Link`. 대화는 서버에 남아 있고 주소(`?c=`)로 돌아올 수 있다. 진행 중에 떠나도 서버에서 계속 진행되고, 돌아오면 그때까지의 기록을 다시 읽는다(팀장 확인 6번).
- 백오피스 다른 화면은 열 때마다 새로 읽으므로 '새로 읽기' 버튼은 두지 않는다. 다른 탭에 같은 예약 화면이 열려 있는 경우는 1차 범위 밖.
- 실행 뒤 대화 안의 앞선 조회 표는 그대로 둔다(그 시점 기록).

## 8. 새 대화 (빈 상태)

대화 카드 가운데 `flex flex-col items-center justify-center gap-2.5 text-center`:
원 `size-11` `bot size-[22px]` → `h3 text-[19px] font-extrabold` "무엇을 도와드릴까요?" → 14px muted 두 줄
"예약·문의·돌상 컨셉을 찾아보고, 필요하면 바꿀 일을 제안해요. / 바꾸는 일은 승인해야 실행돼요." → 예시 칩 3개(`card` 칩).
예시 칩은 **입력칸을 채우고 포커스만 옮긴다(바로 보내지 않음).** 예시 문구는 서비스별로 기획팀이 정한다.

## 9. 주소(쿼리)

| 값 | 뜻 |
| --- | --- |
| `/choidolsang/agent` | 새 대화 |
| `/choidolsang/agent?c={대화 id}` | 그 대화 열기. 없는 id·다른 사람 대화면 대화 카드 안 `Notice` "찾는 대화가 없어요." + 새 대화 버튼은 제목 줄 것 그대로 |

조회 표 펼침, 스크롤, 연결 상태, 입력 중인 글은 주소에 남기지 않는다.
입력 중인 글은 대화를 바꿔도 대화마다 기억하지 않는다(바꾸면 비움).

## 10. 모바일 (768 미만)

- 좌우 16px, 가로 스크롤 없음(조회·답 표는 칸 안에서만 가로로 밀림).
- 본문 `h-[calc(100dvh-3.5rem)] flex flex-col px-4 pt-1 pb-4`. **제목 줄(h2 '에이전트')은 숨기고** h1 `sr-only`만 둔다. 세로 자리를 대화에 준다. 도움말은 사이드 메뉴 서랍의 '사용 설명서'로 간다.
- 위 한 줄 `flex gap-2 mb-2`:
  - 대화 목록 버튼 `flex-1 h-11 rounded-[14px] bg-[var(--surface)] px-3` = `message size-[18px] muted` + 지금 대화 제목(14px 700 `truncate`, 새 대화면 "새 대화") + `chevron-down`. `aria-haspopup="dialog"`, `aria-expanded`, `aria-label="대화 목록 열기. 지금 대화: …"`. 호버 `shadow-[inset_0_0_0_1px_var(--line)]`.
  - 새 대화 아이콘 버튼 `size-11 rounded-[14px] bg-[var(--surface)]` `plus`, `aria-label="새 대화"`.
  - 다른 대화에 승인 대기가 있으면 목록 버튼 제목 뒤에 주황 점 `size-2 rounded-full bg-[var(--warning)]` + `sr-only` "승인 대기 있음".
- **대화 목록은 아래 시트**(도움말 시트와 같은 방식, 오른쪽 서랍은 메뉴 자리): `dialog.showModal()`, `h-[78dvh]`, 위 모서리 20, 뒤 막 `bg-[var(--backdrop)]`.
  머리 `h-14` "대화 목록"(`h2 tabIndex=-1`) + 닫기 `x` `size-10` `aria-label="대화 목록 닫기"`. 몸은 데스크톱과 같은 줄(세로 여백 11px). 아래 `SECONDARY` 전체 폭 "새 대화" `pb-[max(20px,env(safe-area-inset-bottom))]`.
  줄을 누르면 닫고 그 대화로. 뒤 막·Esc·X로 닫힘, 닫으면 목록 버튼으로 포커스.
- 대화 카드 `rounded-[18px]`, 기록 안쪽 `px-3.5 pt-4 pb-5 gap-4`, 내 말풍선 `max-w-[86%]`.
- 승인 카드: `p-3.5`, 바뀌는 것 줄은 라벨 위·값 아래(`grid-cols-1 gap-0.5`), 버튼 두 개 `flex-1`로 반씩.
- 입력칸 `px-2.5 pt-2.5 pb-3`, 키보드가 올라오면 `dvh` 기준으로 같이 올라간다. Enter는 **줄바꿈**(모바일 키보드), 보내기는 버튼으로(개발 참고 5).

## 11. 후속 평가

> **2026-12-02 더함(ADR-0023)**: 후속 평가 **시작**(후보 고르기 → 폼 → 지표 자동 생성 → 확인 창, 상세 '등록됨'의 [평가 시작])은
> `follow-up-start.md`(시안 `follow-up-start.html`)를 따른다. 이 절과 겹치는 곳은 아래 11-5에 적었다.

데이터 모양을 아직 모르므로 항목은 자리 표시: 대상, 평가일, 결과, 점수, 요약, 근거. 단델리온에서 그때그때 가져온다.

### 11-1. 목록 `/{service}/follow-up`

- 제목 줄 `PageHead title="후속 평가" count="42건"`.
- 필터 줄 `flex flex-wrap items-center justify-between gap-3 mb-3`:
  - 결과 칩(`page`) `[전체 42] [확인 필요 5] [보통 12] [좋음 25]` → `?status=`(ADR-0021 A8의 `status`). 결과 값 목록은 단델리온 데이터에 맞춘다. 기본은 '전체'(팀장 확인 9번). 건수를 주지 않으면 칩 숫자와 제목 옆 건수를 숨긴다.
  - 오른쪽 12px FAINT "단델리온 기준 · 오후 2:40에 가져옴" + `TEXT_BUTTON` "새로 읽기". (가져온 것이 실시간이 아님을 알리고, 다시 가져오는 길을 둔다)
- 표 `ListTable` 모양(`overflow-x-auto rounded-[18px] bg-[var(--surface)]`): 평가일(13px muted, `12. 1.`) | 대상(동작 이름 600 + 번호 mono 12px FAINT) | 결과 배지 | 점수(오른쪽, 700 `tabular-nums`, "58점") | 요약(muted, 한 줄 말줄임 `max-w-[420px]`). 행 전체가 상세 링크.
  - 결과 배지 톤 자리: 확인 필요 `idle`, 보통 `muted`, 좋음 `done`.
  - 점수가 없으면 열을 통째로 숨긴다(0만 가득한 열을 두지 않음). 차트는 두지 않는다(숫자 한 칸으로 충분).
- ADR-0021 A8이 커서 방식(`nextCursor`)이므로 페이지 번호 대신 표 아래 가운데 `SMALL` "더 보기"(다음 묶음을 표 아래에 이어 붙임, `nextCursor`가 없으면 숨김). 표 개수 셀렉트는 두지 않는다.
- 정렬은 평가일 내림차순 고정(1차).
- 주소: `?status=`만. 더 보기로 불러온 양은 주소에 남기지 않는다(새로 고침하면 첫 묶음).

### 11-2. 상세 `/{service}/follow-up/{id}`

상세 화면 규칙(스타일 가이드 '상세 화면') 그대로, `max-w-4xl`.

1. 제목 줄: 위 한 줄 `HeadMeta` "평가 FU2412 [복사] [결과 배지]", h2 = **평가 대상**("예약 VQR8GVCP 취소·환불"). 오른쪽 `SECONDARY` "대화 보기"(그 평가가 나온 대화가 있으면) · "예약 보기"(대상 상세). 주 버튼 없음.
2. 정보 시트 `CARD px-5 md:px-7` 묶음 두 개: **평가**(평가일 · 결과 · 점수 "58점 / 100" · 평가 기준) / **대상**(종류 · 번호 링크 · 처리일 · 승인한 사람). 빈 값 `EMPTY_VALUE`.
3. 묶음 머리 "요약" + 카드 `CARD px-7 py-5` 안 마크다운(15px).
4. 묶음 머리 "근거 3건" + 기록 카드 모양(`GoodplaceLogPanel`과 같은 줄): 시각(FAINT 13px) | 종류 태그(대화·데이터·규칙 등, `TAG`) + 본문 15px | 오른쪽 `ROW_ACTION`(대화 보기·예약 보기, 링크가 없으면 빈칸). 0건이면 묶음째 숨긴다.
- 모바일: 시트는 2열, 근거는 시각을 본문 아래 줄로, 제목 줄 버튼은 다음 줄.

### 11-3. 상태

| 상태 | 모양 |
| --- | --- |
| 불러오는 중 | `Notice` "불러오고 있습니다." |
| 없음 | `Notice` "아직 후속 평가가 없어요." / 필터 있음 "확인 필요 평가가 없어요." |
| 단델리온 오류·시간 초과 | `ErrorNotice` "후속 평가를 가져오지 못했어요." + "다시 시도" |
| 401(운영 문제) | `Notice` "지금은 후속 평가를 볼 수 없어요." (다시 시도 없음) |
| 없는 id | `Notice` "찾는 평가가 없어요." |

### 11-4. 모바일 목록

표 대신 카드 줄(기존 모바일 목록과 같음) `CARD px-4 py-3.5 mb-2`: 1줄 날짜 · 번호(12px FAINT) + 오른쪽 결과 배지 / 2줄 대상 15px 700 + 점수(13px FAINT) / 3줄 요약 13px muted 두 줄 말줄임. 칩은 `flex-wrap`.

### 11-5. 평가 시작으로 바뀌는 곳 (`follow-up-start.md`)

- 11-1 제목 줄 오른쪽에 `PRIMARY` 링크 "평가 대상 후보"(`/follow-up/new`). `/me` 범위에 `follow_ups.write`가 없으면 없음.
- 목록·상세의 대상 이름은 `followUpActionTitle`: 액션 한글 표시 이름 → 요약 → 액션 이름 순.
- 11-2 상세: 상태가 '등록됨'이면 제목 줄 주 버튼 "평가 시작"(확인 창). 정보 시트 '평가' 묶음에 '지표' 칸(두 칸 폭) 추가. 시작 뒤 제목 위 성공 줄.
- 새 화면 `/follow-up/new`(후보), `/follow-up/new?candidate=`(폼).

## 12. 접근성

### 12-1. 화면 읽기 (aria-live)

- 기록 `div role="log" aria-label="대화 기록"`에는 **`aria-live="off"`**를 준다. 글자가 조각조각 붙을 때마다 읽히면 들을 수 없기 때문이다.
- 대신 대화 카드 안에 보이지 않는 알림 칸 두 개를 둔다(`sr-only`):
  - `aria-live="polite" aria-atomic="true"`: 아래 때만 글을 바꾼다.
    - status: 새 문구가 오면(같은 문구 반복은 건너뜀, 최소 2초 간격) "예약 데이터를 살펴보는 중".
    - query: "예약 조회 3건".
    - clarification: 질문 전문 + "보기 3개".
    - answer: **끝났을 때 한 번** 마크다운을 글자로 바꾼 전문. 500자가 넘으면 앞 두 문장 + "답이 길어요. 대화 기록에서 읽어 주세요."
    - 승인 처리 결과: "실행됐어요. 예약 취소·환불", "거절했어요", "실패했어요. {이유}".
    - 중지·다시 연결됨.
  - `aria-live="assertive"`(`role="alert"` 요소는 저절로): error, 429·409 안내는 `status`라 polite, 연결 실패·401은 alert.
- `action_request`가 오면 polite 칸에 "승인이 필요해요. 예약 VQR8GVCP 취소·환불, 환불 50,000원, 되돌릴 수 없어요."를 넣고 포커스를 옮긴다(12-2).
- 도는 원은 `aria-hidden`. `prefers-reduced-motion`이면 돌지 않는다(멈춘 원).

### 12-2. 포커스

| 때 | 포커스 |
| --- | --- |
| 화면 열기 / 새 대화 / 대화 바꾸기 | 입력칸 (모바일은 옮기지 않음, 키보드가 뜨므로) |
| 질문 보냄 | 입력칸에 그대로 |
| 승인 카드 도착 (입력칸이 잠기므로) | 포커스가 입력칸에 있었으면 카드 동작 이름 `h4`(`tabIndex=-1`)로. 다른 곳(대화 목록 등)에 있었으면 옮기지 않는다 |
| 승인/거절 누름 → 버튼이 막힘 | 카드 `h4`로 옮겨 둔다(막힌 버튼에서 포커스가 사라지지 않게) |
| 처리 뒤 흐름이 이어지다 `done` | 입력칸 |
| 되묻기 보기 누름 | 입력칸 |
| 중지 | 입력칸 |
| 401 화면 | 그 안내 `h3` |

- 화면 순서(Tab): 제목 줄 → 대화 목록 → 대화 기록 안 링크·버튼(조회 펼침, 대상 링크, 보기, 승인·거절, 복사) → 입력칸 → 보내기/중지.
- 승인 카드에서 Enter·Space는 누른 버튼에만 작동한다. 카드 도착 때 승인 버튼에 바로 포커스를 주지 않는다(실수로 Enter를 눌러 승인하지 않게).

### 12-3. 키보드

- 입력칸 Enter = 보내기, Shift+Enter = 줄바꿈.
- **한글 조합 중(`event.nativeEvent.isComposing` 또는 `keyCode === 229`) Enter는 보내지 않는다.** 그러지 않으면 마지막 글자가 두 번 가거나 잘린다.
- 실행 중·승인 대기 중 Enter는 아무 일도 하지 않는다(줄바꿈도 안 함, Shift+Enter만 줄바꿈).
- 글이 비었거나 공백뿐이면 보내지 않는다.
- 모바일(터치 기기, `pointer: coarse`)은 Enter = 줄바꿈, 보내기는 버튼.

### 12-4. 그 밖

- 아이콘만 있는 버튼: 보내기 `aria-label="보내기"`, 새 대화(모바일) "새 대화", 답 복사 "답 복사", 복사(번호) "평가 번호 복사", 시트 닫기 "대화 목록 닫기". 복사하면 polite "복사했어요".
- 조회 펼침 `button aria-expanded aria-controls`, 표는 `caption sr-only` "예약 조회 결과 3건".
- 보기 칩 묶음 `fieldset aria-label`(되묻기 주제), 칩 `aria-pressed`.
- 승인 카드 `section aria-labelledby={h4 id}`, 보내는 중 `aria-busy="true"`.
- 색만으로 구분하지 않는다: 모든 상태에 배지 글자, 되돌림은 태그 글자 + "주의" 라벨, 승인 대기는 막대 + 배지 글자.
- 클릭되는 것(대화 줄, 조회 머리, 보기 칩, 버튼, 링크, 표 행)은 모두 `cursor-pointer` + 호버 변화 + FOCUS 링. 막힌 보기 칩·0건 조회 머리는 `cursor-default`.

## 13. 다크 모드

새 색 없음. 대화 카드 `--surface`, 말풍선·조회 칸·바뀌는 것 칸 `--background`, 승인 카드 선 `--line`, 막대 `--warning`, 주의 상자 `--warning-soft`, 연결 띠 soft 토큰, 위험 확인 버튼 `--error` + `--on-accent`.
캡처 `preview/에이전트-대화-다크.png`, `preview/에이전트-모바일-다크.png`로 확인. 승인 카드 선은 다크에서도 `--line`이라 바탕과 갈린다.

## 14. 쓸 기존 부품·새로 필요한 것

- 기존: `PageHead`, `GroupHead`, `HeadMeta`, `Notice`, `ErrorNotice`, `StatusBadge`(+`STATUS_TONE_CLASS_NAMES`), `TAG_CLASS_NAME`, `REASON_TAG_CLASS_NAME`, `chipClassName('card')`, `PRIMARY`/`SECONDARY`/`DANGER_PRIMARY`/`SMALL`/`ROW_ACTION`/`ICON_BUTTON`/`TEXT_BUTTON`, `ERROR_BOX_CLASS_NAME`, `CARD_CLASS_NAME`, `FOCUS`/`FAINT`, `ListTable`, `Pagination`, `CopyCodeButton`, 상세 정보 시트(`detail-parts`), 기록 카드 모양, `GuideProse`의 마크다운 규칙과 참고·주의 상자, 도움말 시트의 `dialog` 방식.
- 새:
  - `AgentChat`(화면 틀·두 열), `AgentConversationList`(데스크톱 목록 + 모바일 시트), `AgentTurn`(이벤트별 그리기), `AgentQueryResult`, `AgentApprovalCard`, `AgentClarification`, `AgentComposer`, `AgentConnectionBar`, `AgentLiveRegion`.
  - 마크다운: `GuideProse`를 크기 옵션(`size="chat"`, 15px/26px)으로 넓혀 쓴다. 새 렌더러를 만들지 않는다.
  - `FollowUpList`, `FollowUpDetail`, 라우트 `/{service}/follow-up/[id]`.
  - 도는 원(`Spinner`): `size-3.5 rounded-full border-2 border-current/25 border-t-current animate-spin motion-reduce:animate-none` (토큰 색 그대로, 아이콘 파일 아님).

### 새 아이콘 (`apps/backoffice/public/icons/`, `ICON_NAMES`에 등록)

24 viewBox, `fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`.

| 파일 | 모양 | 쓰는 곳 |
| --- | --- | --- |
| `stop.svg` | 둥근 네모 `<rect x="6" y="6" width="12" height="12" rx="2"/>` | 중지 버튼 |
| `table.svg` | 표 `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>` | 조회 결과 머리 |
| `arrow-right.svg` | 오른쪽 화살표 `<path d="M5 12h14M12 5l7 7-7 7"/>` (기존 `arrow-left`와 짝) | 승인 카드 '이전 → 새 값' |

보내기 `arrow-up`, 새 대화 `plus`, 단델리온 `bot`, 복사 `copy`, 다시 연결됨 `check`, 대화 목록(모바일) `message`, 닫기 `x`는 기존 파일.

## 15. 개발 작업 목록과 수락 기준

1. 아이콘 3개 추가·등록. 수락: 기존 선 굵기, 글자색을 따라감.
2. 에이전트 화면 틀(두 열, 페이지 스크롤 없음, 제목 줄 새 대화). 수락: 1440·1024에서 기록만 스크롤되고 입력칸이 늘 아래에 보임. 가로 스크롤 없음.
3. 대화 목록(묶음·현재·승인 대기·진행 중·더 보기·빈·오류) + `?c=` 주소. 수락: 줄을 누르면 주소가 바뀌고 그 대화가 맨 아래부터 열림. 새로 고침해도 같은 대화. 뒤로 가기로 앞 대화.
4. 스트리밍 이벤트 그리기(status·query·clarification·answer·error·done). 수락: 3절 표대로. status는 한 줄만, done 뒤 사라짐. 조회는 기본 접힘, 20줄 제한. 맨 아래가 아닐 때 '새 내용' 버튼.
5. 승인 카드. 수락: 4절 상태 7가지가 시안 (b)와 같음. 누르면 응답까지 두 버튼 막힘(두 번 눌러도 요청 하나). 되돌릴 수 없는 동작은 태그·주의 상자·위험 확인 버튼. 처리 뒤 바뀌는 것 칸이 남음. 실행됨에 대상 링크.
6. 입력칸·중지. 수락: Enter/Shift+Enter, 한글 조합 중 Enter 무시, 실행 중 중지 버튼과 안내, 승인 대기 중 잠김, 중지 뒤 한 줄 안내.
7. 오류·끊김. 수락: 6절 표의 문구·위치. 429 초 세기, 409 안내, 두 경우 모두 적은 글 유지. 다시 연결 3번 뒤 '다시 연결'. 단델리온 401과 세션 401을 구분.
8. 접근성. 수락: 12절. 화면 읽기 프로그램(VoiceOver)으로 질문 → 진행 → 승인 카드 → 승인 → 답까지 조각 읽기 없이 들림. Tab만으로 승인·거절·중지.
9. 모바일. 수락: 375에서 제목 줄 숨김, 목록 버튼·시트, 승인 버튼 반반, 키보드가 입력칸을 가리지 않음.
10. 후속 평가 목록·상세·상태. 수락: 11절, 두 서비스 모두. `?status=` 유지, 더 보기. 점수 없으면 열 숨김.
11. 확인: 1440·1024·375, 라이트·다크에서 시안과 비교(팀장이 화면 확인).

## 16. 개발 참고

1. 다시 붙으면 `snapshot`으로 화면 상태를 통째로 바꾼다(ADR-0021 4-3). 이때 펼쳐 둔 조회 표, 사용자가 올려 둔 스크롤 위치는 이벤트 id 기준으로 지킨다.
2. 승인·거절 요청에는 같은 카드에서 두 번 가지 않게 클라이언트에서 막고, 서버도 같은 요청 id(멱등 키)로 받는다. 응답이 "이미 처리됨"이면 그 상태로 그린다.
3. 오류 코드는 ADR-0021 8-1 표 그대로 쓰고, 화면 문구는 이 명세 6절(해요체)로 바꾼다. 질문 POST의 429에도 `Retry-After`를 넘겨 주면 초 세기를 한다(없으면 "잠시 뒤에").
4. 승인 카드에 필요한 값: 동작 종류, 동작 이름, 대상(종류·번호·상세 주소·짧은 설명), 바뀌는 것 목록(라벨·이전 값·새 값·보조 설명·금액 여부), 되돌림 정도(가능·일부·안 됨), 상태, 처리한 사람·시각, 실패 이유, 실행 뒤 대상 주소들. **ADR-0021 6-2의 `action_request`는 지금 `title, description, status, expiresAt, summary[{label,value}]`뿐이라 이전 값·되돌림·대상 주소·처리자가 없다**(팀장 확인 2번). 받을 수 없으면 `summary`를 라벨·값 줄로만 그리고, 되돌림은 soine가 액션 종류(연동 API 경로)로 정한다.
5. 한글 IME: `onKeyDown`에서 `isComposing` 확인. 모바일 판별은 `matchMedia('(pointer: coarse)')`.
6. 답 마크다운의 HTML은 막고, 링크는 앱 안 주소만 `Link`, 밖은 새 탭 `rel="noreferrer"`.
7. 진행 중에 다른 화면으로 가도 서버 쪽 진행이 멈추지 않는 구조여야 7절(같은 탭 링크)이 맞다. 멈춘다면 실행 중에는 링크를 새 탭으로 연다.
8. 대화 목록의 승인 대기·진행 중 표시는 목록 API가 그 값을 줘야 한다.
9. 후속 평가는 단델리온에서 그때그때 가져오므로 시간 초과(504 `agent_timeout`)를 오류 카드로 보여 준다. 커서 방식이라 더 보기를 쓴다.
10. 조회 표는 `rows` 최대 500줄이 올 수 있다. 화면은 20줄만 그리고, `truncated`면 "외 N건" 뒤에 "(일부만 받음)"을 붙인다.
11. `expiresAt`이 있으면 대기 카드 상태 줄 오른쪽에 FAINT "오후 3:04까지"를 보인다(남은 시간 초 세기는 하지 않음).

## 17. 팀장에게 확인할 것

1. **대화 목록 위치**: 데스크톱은 본문 안 왼쪽 272px 카드, 모바일은 위 한 줄 버튼 + 아래 시트. **추천: 이대로.** 사이드 메뉴(240) 옆에 목록이 하나 더 생겨 본문이 약 850px이 되지만, 대화 화면은 글이 760px 안에 있어 충분하다.
2. **승인 카드의 '바뀌는 것' 항목을 액션마다 누가 정하나, 그리고 이전 값·되돌림 정도를 받을 수 있나.** ADR-0021의 `summary[{label,value}]`만으로는 "예약중 → 취소환불", "되돌릴 수 없음"을 그릴 수 없다. **추천: 단델리온 명세에 액션 종류(연동 API 경로)·대상 id·이전/새 값을 넣어 달라고 하고, soine가 종류별 표시 항목과 되돌림 정도를 정한다.** 안 되면 1차는 `summary` 줄 + soine가 경로로 정한 되돌림 태그만.
3. **거절할 때 사유를 받나.** **추천: 1차는 받지 않는다.** 거절 뒤 입력칸에 이유를 적으면 단델리온이 이어서 다른 안을 낼 수 있다.
4. **승인 대기 중 [중지]를 누르면** 그 요청을 '처리 안 됨'으로 닫는가, 대기로 남기는가. **추천: 닫는다.** 남겨 두면 나중에 맥락 없이 승인될 수 있다. 같은 이유로 대기 요청에 만료 시간(예: 30분)을 두는 것도 기획팀과 정한다.
5. **대화 지우기·이름 바꾸기**를 두나. **추천: 1차는 두지 않는다.** 승인 기록이 들어 있는 대화를 지우는 것은 데이터 삭제 정책이라 사람이 정해야 한다.
6. **실행된 대상 링크를 같은 탭으로 여나.** **추천: 같은 탭**(대화는 `?c=`로 돌아옴). 단, 진행 중에 떠나면 서버가 멈추는 구조라면 실행 중에만 새 탭(개발 참고 7).
7. **데스크톱에서 대화 목록 접기 버튼**을 두나. **추천: 두지 않는다.** 1024에서도 대화 칸이 약 450px 이상 남는다. 좁다는 의견이 나오면 그때 추가.
8. **대화는 직원 개인 것인가, 팀이 함께 보나.** **추천: 내 대화만 목록에 보인다.** 다만 다른 직원 대화의 승인 대기를 볼지(대신 승인)는 권한 정책이라 기획팀에서 정한다.
9. **후속 평가 기본 필터**: '전체'인가 '확인 필요'인가. **추천: 전체**(다른 목록 화면과 같음). 확인 필요 건수는 칩 숫자로 바로 보인다. 사이드 메뉴에 확인 필요 건수 배지를 다는 것은 다음에.
10. **후속 평가 점수 표시**: 점수가 있다면 숫자만(차트 없음). **추천: 숫자 "58점"만.** 추이를 봐야 하는 요구가 생기면 그때 차트를 검토한다.
11. **예시 질문 칩 문구**(빈 상태)와 굿플레이스 자리 글자. 기획팀이 서비스별로 3개씩 정해 준다.
