# 백오피스 웹 푸시 화면 명세

범위: 계정 페이지(`/{service}/accounts`) 맨 위 `이 기기 푸시 알림` 카드, 계정 목록의 푸시 표시, 계정 상세의 `푸시 알림` 카드,
알림 종 창 맨 아래 링크, 기기에 뜨는 알림 모양, 앱·푸시 아이콘.
시안: `web-push.html` (주소 끝 `#dark`로 다크). ①계정 페이지 넓은 화면 ②이 기기 카드 상태별 ③결과 줄 경우 ④계정 상세 카드 ⑤좁은 화면 ⑥알림 종 링크 ⑦기기 알림 ⑧아이콘.
그림 원본: `web-push-assets/` (SVG. 개발이 PNG로 내보내 배치한다, 8절 표).
근거: `docs/adr/ADR-0027-백오피스-웹-푸시.md`, `docs/issues/웹-푸시-알림.md`. **아래 "확정"이 두 문서보다 우선한다.**
따르는 규칙: `goodplace-style-guide.md`(카드·버튼·빈·오류), `backoffice-theme.md`(다크). 색·그림자는 `globals.css` 토큰과 그 투명도만.
`dark:` 클래스 없음. **왼쪽 색 막대(inset 3px 등)를 쓰지 않는다.**

## 0. 확정 (팀장 전달, ADR과 다른 점)

| 항목 | 확정 | ADR과 차이 |
| --- | --- | --- |
| 문구 | 종류 문장 + 예약·케이스 번호만. 제목 앞 서비스 이름 | 같음(D-1 B) |
| 조용한 시간 | 22~08시(한국 시각) 보류, 아침 8시에 보냄 | 같음(D-2 B) |
| 묶기 | **묶지 않고 하나씩** | ADR 5-4 묶음 문구 없앰 |
| 로그아웃 | **구독 유지**. 화면에 "공용 기기라면 끄고 로그아웃하세요" | ADR "로그아웃 때 지움" 없앰 |
| 받을 서비스 | **관리자별**. 어느 기기에서 바꿔도 같고, 켠 서비스 알림만 그 관리자의 켜진 기기 모두로 간다. 처음엔 권한 있는 서비스 모두 켬 | ADR의 기기별 `services` 대신. API·표는 기획 몫 |
| 누가 바꾸나 | 관리자끼리 서로 바꿀 수 있다(본인 포함). 계정 화면에서 | ADR에 없음 |
| 화면 자리 | **설정 창(모달) 없음.** 모두 계정 페이지에 모은다. 계정 메뉴·서랍의 `푸시 알림 설정` 입구도 없음 | ADR 6-3 설정 창·입구 2곳 없앰 |
| 기기 | "이 기기에서 받기"(구독)는 본인 기기만, 계정 페이지 맨 위 카드에서 | |
| 알림함 | 서비스 안 알림 종 목록은 그대로 공용 | 같음 |
| 앱 | 두 서비스 공용 하나. 아이콘은 파란 바탕에 흰 글자 `소이네`. 이름은 `소이네`(추천, 7절) | ADR `Soine 관리`에서 바꿈 |

## 0-1. 바뀐 자리 (2026-12-02, 사용자 요청)

아래 2절·3절의 계정 페이지 맨 위 카드는 없앴다. 지금 화면은 이렇다(아래 2·3절은 기록으로 남긴다).

- **이 기기 켜기·끄기**: 넓은 화면은 헤더 오른쪽 위 내 이름 메뉴 맨 위 `이 기기 푸시 알림` 스위치(`role="menuitemcheckbox"`),
  그 아래 구분선과 `내 비밀번호 바꾸기`. 좁은 화면은 서랍 아래 내 이름 칸(이름·비밀번호·로그아웃 줄과 화면 모드 사이)에 같은 스위치(`role="switch"`).
  구현은 `push-device-toggle.tsx` + `lib/use-push-device.ts`. 메뉴·서랍이 열릴 때 상태를 확인한다.
- 켜짐·꺼짐만 스위치로 바꾼다. 바꾸는 중·확인 중·차단됨·아이폰 Safari·지원 안 함·준비 안 됨·확인 실패는 비활성(`aria-disabled`)이고,
  스위치 아래 짧은 한 줄을 둔다(예: `브라우저 설정에서 알림을 허용해 주세요.`, `홈 화면에 추가한 앱에서 켤 수 있어요.`). 실패도 짧은 한 줄.
  켜짐 상태 보조 문구·결과 줄·마지막 보낸 시각은 두지 않는다.
- **시험 알림 버튼은 화면에서 없앴다.** 백엔드 `POST /admin/push/subscription/test`는 그대로 둔다.
- 알림 종 창 맨 아래 줄은 `내 푸시 알림 설정` → 내 계정 상세의 받을 서비스(`/{service}/accounts/{내 id}#push`).
- 로그아웃해도 이 기기로 푸시가 온다는 안내는 사용 설명서에만 둔다.
- 쓰지 않게 된 아이콘 `share`는 지웠다(`bell-off`는 계정 목록 태그에서 계속 쓴다).

## 1. 이 화면이 답하는 질문

- 맨 위 카드: "**지금 이 기기로 내 알림이 오는가? 안 오면 무엇을 켜면 되나?**"
- 목록·상세: "**누가 어떤 서비스 푸시를 받는가?**"

알림이 오려면 둘 다 켜져야 한다: **그 관리자의 받을 서비스**(목록·상세) 그리고 **이 기기**(맨 위 카드).
맨 위 카드의 결과 줄이 둘을 합친 답을 한 줄로 말한다.

```text
/{service}/accounts
┌ 이 기기 푸시 알림 ───────────────────────────────────────┐
│ [결과 줄] ✓ 이 기기로 초이돌상 알림이 와요                  │
│ 켜져 있어요                       [시험 알림 보내기][이 기기에서 끄기] │
│ 마지막으로 보낸 알림 12월 2일 오후 3:10                     │
│ 로그아웃해도 이 기기로 푸시가 와요. 여럿이 쓰는 기기라면 …   │
└───────────────────────────────────────────────────────┘
계정 4개                                         [새 계정]
 이름        이메일       서비스 권한 · 푸시              상태 …
 김운영 [나]  …           [초이돌상 🔔] [굿플레이스 🔕]   사용 중
 …                         (보기만. 바꾸기는 상세)
```

## 2. 알림 종 창 맨 아래 링크 (`notification-bell.tsx`)

추천대로 링크 하나만 둔다. 계정 메뉴·서랍에는 입구를 두지 않는다(사이드 메뉴 `계정`이 이미 있다).

```tsx
<div className="shrink-0 border-t border-[var(--line)]/60 p-1.5">
  <Link className={PUSH_ENTRY_CLASS_NAME} href={`/${service}/accounts`} onClick={() => close(false)}>
    <Icon className="size-4 shrink-0" name="bell" />
    푸시 알림 설정
    <Icon className="ml-auto size-4 shrink-0 text-[var(--muted)]/70" name="chevron-right" />
  </Link>
</div>
```

```ts
const PUSH_ENTRY_CLASS_NAME = `flex h-11 w-full cursor-pointer items-center gap-2 rounded-[14px] px-3.5 text-[13px] font-semibold text-[var(--muted)] transition hover:bg-[var(--background)] hover:text-[var(--foreground)] active:bg-[var(--line)]/50 ${FOCUS_CLASS_NAME}`;
```

- 목록 칸 아래 고정(목록이 길어도 늘 보인다). 로딩·오류·빈 목록일 때도 보인다.
- ↑↓ 이동은 지금처럼 목록 링크끼리만. 이 줄은 Tab으로 간다.
- 이미 계정 페이지에 있으면 창만 닫힌다(같은 주소).

## 3. 계정 페이지 맨 위 `이 기기 푸시 알림` 카드 (`push-device-card.tsx`, 새)

### 3-1. 자리와 틀

- `AccountListPage`(`admin-account-pages.tsx`)에서 `AdminAccountTable` **위**에 둔다. 아래 목록과 사이 `mb-7`(묶음 사이 간격).
- 새 계정·계정 상세 화면에는 두지 않는다.

```tsx
<section aria-labelledby={titleId} className={`${HERO_CLASS_NAME} mb-7 max-w-4xl`}>
  <h2 className="text-[17px] font-extrabold" id={titleId}>이 기기 푸시 알림</h2>
  <ResultLine className="mt-4" />      {/* 3-2 */}
  <DeviceBlock className="mt-5" />     {/* 3-3 */}
</section>
```

- 넓은 화면 폭 `max-w-4xl`(상세·폼과 같은 폭). 목록 표는 지금처럼 전체 폭.
- 열 때 기기 상태를 판단한다(3-3). 화면에 다시 돌아오면(`visibilitychange` → visible, `focus`) 다시 판단한다(차단을 풀고 돌아온 경우).
- 내 받을 서비스는 목록 데이터(내 줄)에서 읽는다. 목록에서 내 줄이 안 보이면(검색·페이지) 따로 한 번 부른다(개발 판단).

### 3-2. 결과 줄

```tsx
<div aria-live="polite" className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-3.5 ${box}`} role="status">
  <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full bg-[var(--surface)] ${dot}`}>
    <Icon className="size-[18px]" name={icon} />
  </span>
  <p className="min-w-0 flex-1 text-[15px] font-bold break-keep">{text}</p>
  {link}
</div>
```

| 경우 (위에서부터 먼저 맞는 것) | `icon` | `box` / `dot` | 글 | 오른쪽 링크 |
| --- | --- | --- | --- | --- |
| 확인 중 | - | `bg-[var(--background)]` | `text-sm font-normal text-[var(--muted)]` "확인하고 있어요." | |
| 기기가 `on`이 아님 | `bell-off` | `bg-[var(--background)]` / `text-[var(--muted)]` | 이 기기로는 알림이 오지 않아요 | |
| 기기 `on`, 내 받을 서비스 모두 꺼짐 | `bell-off` | `bg-[var(--warning-soft)]` / `text-[var(--warning)]` | 내 받을 서비스가 모두 꺼져 있어 알림이 오지 않아요 | **`내 계정에서 켜기`** |
| 기기 `on`, 켠 서비스 있음 | `check` | `bg-[var(--success-soft)]` / `text-[var(--success)]` | 이 기기로 {켠 서비스} 알림이 와요 | |
| 내 받을 서비스를 못 읽음, 기기 `on` | `bell` | `bg-[var(--background)]` / `text-[var(--muted)]` | 이 기기는 켜져 있어요 | |

- {켠 서비스}: `ADMIN_SERVICE_LABELS` 순으로 `·` 이어 붙임. 예: "이 기기로 초이돌상·굿플레이스 알림이 와요".
- `내 계정에서 켜기`: `Link` → 내 계정 상세 `/{service}/accounts/{내 id}#push`(4-2 카드로 바로 내려감).
  모양 `ROW_ACTION_BUTTON_CLASS_NAME` + 끝 `chevron-right`(`ROW_ACTION_ICON_CLASS_NAME`). 좁은 화면에서는 글 아래 줄로 내려간다(`flex-wrap`, 링크 `ml-12`).
- 기기가 꺼져 있을 때는 링크를 두지 않는다. 바로 아래 기기 칸이 할 일을 보여 준다.
- 상태는 글이 알린다(색만으로 구분하지 않음). 아이콘은 `aria-hidden`.

### 3-3. 기기 칸 (`DeviceBlock`)

넓은 화면: `md:flex md:items-start md:justify-between md:gap-6` — 왼쪽 글(상태·안내), 오른쪽 버튼.
좁은 화면: 글 아래 버튼(`mt-4`), 버튼은 전체 폭.

```tsx
<div className="md:flex md:items-start md:justify-between md:gap-6">
  <div className="min-w-0 md:max-w-xl">
    <p className="text-[15px] font-semibold">{title}</p>
    <p className="mt-0.5 text-sm leading-relaxed break-keep text-[var(--muted)]">{description}</p>
    {list}
  </div>
  <div className="mt-4 grid grid-cols-2 gap-2 md:mt-0 md:flex md:shrink-0">{buttons}</div>
</div>
{result /* 버튼 결과 한 줄 */}
{sharedDeviceNote /* on만 */}
```

목록 모양은 사용 설명서의 `.guide-bullet`·`.guide-steps`/`.guide-step` 클래스를 쓴다. 목록 `mt-3 text-sm leading-relaxed break-keep`.

#### 상태 고르기 (위에서부터 먼저 맞는 것)

| 순서 | `kind` | 판단 |
| --- | --- | --- |
| 0 | `checking` | 판단 중 |
| 1 | `ios-install` | iOS(아이패드 포함)이고 `display-mode: standalone`도 `navigator.standalone`도 아님 |
| 2 | `unsupported` | `serviceWorker`·`PushManager`·`Notification` 중 하나 없음 |
| 3 | `unavailable` | `GET /api/admin/push/config` 503 |
| 4 | `blocked` | `Notification.permission === 'denied'` |
| 5 | `on` | 브라우저 구독이 있고 서버 `status` 200(공개키도 같음) |
| 6 | `off` | 그 밖(서버에 없으면 브라우저 구독을 풀고 꺼짐) |
| - | `load-error` | `config`·`status`가 503·404 말고 실패. 401이면 "로그인이 끝났어요. 다시 로그인해 주세요."(다시 시도 없음) |

아이폰 Safari(홈 화면 앱 아님)는 `PushManager`가 없으므로 1번이 2번보다 먼저여야 한다.

#### 상태별 화면

| `kind` | 제목 | 설명 | 목록 | 버튼 |
| --- | --- | --- | --- | --- |
| `checking` | (없음) `text-sm text-[var(--muted)]` "확인하고 있어요." | | | |
| `ios-install` | 홈 화면에 추가해야 받을 수 있어요 | 아이폰은 홈 화면에 추가한 앱에서만 푸시가 와요. | ⓐ | 없음 |
| `unsupported` | 이 브라우저는 푸시를 지원하지 않아요 | 크롬, 엣지, 사파리 최신 버전에서 열어 주세요. | | 없음 |
| `unavailable` | 아직 푸시를 쓸 수 없어요 | 서버 준비가 끝나지 않았어요. 관리자에게 알려 주세요. | | 없음 |
| `blocked` | 알림이 차단되어 있어요 | 허용으로 바꾼 뒤 이 화면으로 돌아오세요. | ⓑ | 없음 |
| `off` | 이 기기는 꺼져 있어요 | 켜면 내가 받는 서비스 알림이 이 기기로 와요. | ⓒ | `PRIMARY` 이 기기에서 푸시 받기 (좁은 화면 `col-span-2`) |
| `on` | 이 기기는 켜져 있어요 | ⓓ 발송 기록 | | `SECONDARY` (`bell` 아이콘) 시험 알림 보내기 + `DANGER_BUTTON` 이 기기에서 끄기 |
| `load-error` | (없음) `ERROR_BOX role="alert"` "이 기기 상태를 확인하지 못했어요." | | | `SMALL_BUTTON` 다시 시도 |

ⓐ 아이폰 안내 (`ol.guide-steps`)

1. Safari 아래쪽 공유 버튼 `<Icon name="share" className="inline size-4 align-[-3px]" />`(옆에 `<span className="sr-only">공유</span>`)을 눌러요.
2. `홈 화면에 추가`를 골라요.
3. 홈 화면의 `소이네`로 열고 다시 로그인해요.
4. 계정 화면에서 `이 기기에서 푸시 받기`를 눌러요.

- 이름은 `font-semibold text-[var(--foreground)]`로만 구분(따옴표 없이).
- 아래 `mt-3 text-xs text-[var(--muted)]/70`: "iOS 16.4 이상에서 돼요. 홈 화면 앱은 Safari와 로그인이 따로예요."

ⓑ 차단 풀기 (`ul`, `.guide-bullet`)

- `컴퓨터`(semibold) 주소창 왼쪽 사이트 정보 버튼 → 알림 → 허용
- `휴대폰`(semibold) 설정 → 알림 → 브라우저(또는 소이네) → 허용

ⓒ 꺼짐 — 허용 창 전에 보여 주는 우리 설명 (`ul`)

- 10분마다 확인해서 보내요. 밤 10시~아침 8시에 생긴 알림은 아침 8시에 보내요.
- 잠금 화면에도 보여서, 고객 이름 없이 예약·케이스 번호만 나와요.
- 버튼을 누르면 브라우저가 알림을 허용할지 물어요. 허용을 눌러 주세요. ← `Notification.permission === 'default'`일 때만

ⓓ 켜짐 설명(이 기기 기준)

- `lastSuccessAt` 있음: "마지막으로 보낸 알림 12월 2일 오후 3:10"(`time`, 올해면 연도 생략)
- 없음: "아직 보낸 알림이 없어요."
- `lastFailureAt`이 더 나중: `text-[var(--warning)]` "최근에 보내지 못했어요. 시험 알림으로 확인해 주세요."

버튼 결과 한 줄 (기기 칸 아래 `mt-3 text-sm` `role="status"`):

| 경우 | 버튼 | 글 |
| --- | --- | --- |
| 켜는 중 | `켜는 중...` `disabled` | |
| 허용 창을 그냥 닫음(`default`) | 쉴 때 | `text-[var(--muted)]` "허용하지 않아서 켜지 않았어요. 다시 누르면 다시 물어요." |
| 거절(`denied`) | | `blocked`로 바뀜 |
| 켜기 409(기기 10대) | | `ERROR_BOX` "기기는 10대까지 켤 수 있어요. 안 쓰는 기기에서 꺼 주세요." |
| 켜기 그 밖 실패 | | `ERROR_BOX` "켜지 못했어요. 잠시 뒤에 다시 눌러 주세요." |
| 켜기 성공 | `on`으로 바뀜 | `text-[var(--brand)]` "켜졌어요. 시험 알림을 보내 볼까요?"(화면을 떠나면 사라짐) |
| 시험 보내는 중 | `보내는 중...` `disabled` | |
| 시험 202 | 10초 동안 `disabled` | `text-[var(--muted)]` "시험 알림을 보냈어요. 몇 초 안에 오지 않으면 휴대폰 알림 설정을 확인해 주세요." |
| 시험 429 | 쉴 때 | `text-[var(--muted)]` "잠시 뒤에 다시 눌러 주세요." |
| 시험·끄기 실패 | 쉴 때 | `text-[var(--error)]` "보내지 못했어요." / "끄지 못했어요." + " 잠시 뒤에 다시 눌러 주세요." |
| 끄는 중 | `끄는 중...` `disabled` | |

- 권한 묻기(`Notification.requestPermission`)는 **[이 기기에서 푸시 받기] 누름 처리 안에서 맨 먼저** 부른다(사파리는 사용자 동작 안에서만 묻는다). 공개키는 카드를 그릴 때 받아 둔다.
- [이 기기에서 끄기]는 확인 창 없이 바로(다시 켜기 쉬움).
- 내 받을 서비스가 모두 꺼져 있어도 시험 알림은 보낸다(기기 확인용).
- 공용 기기 안내(`on`만, 맨 아래 `mt-4 text-xs leading-relaxed text-[var(--muted)]/70`):
  "로그아웃해도 이 기기로 푸시가 와요. 여럿이 쓰는 기기라면 끄고 로그아웃하세요."

## 4. 관리자별 `푸시 알림`

### 4-1. 목록에서는 보기만, 바꾸기는 상세 (추천)

추천 이유:
- 목록 행은 행 전체가 상세 링크(표는 `after:absolute inset-0`, 모바일 카드는 카드 전체 `Link`이고 "안에 다른 버튼을 두지 않는다" 규칙). 스위치를 넣으면 이 규칙을 깬다.
- 관리자가 몇 명뿐이라 상세로 한 번 들어가는 비용이 작다. 대신 목록에서 **누가 무엇을 받는지는 바로 보이게** 한다.

목록 표시 — 새 열을 만들지 않고 지금 `서비스 권한` 열의 태그에 녹인다(같은 서비스 이름을 두 번 쓰지 않음).

- 열 이름 `서비스 권한` → `서비스 권한 · 푸시`.
- 태그 `AccountServiceTags`에 `pushServices` prop 추가. 권한 서비스 태그마다 끝에 아이콘:
  - 받음: `<Icon name="bell" className="size-3 text-[var(--brand)]" />` + `<span className="sr-only">, 푸시 받음</span>`
  - 안 받음: `<Icon name="bell-off" className="size-3 text-[var(--muted)]/70" />` + `<span className="sr-only">, 푸시 안 받음</span>`
  - 태그 클래스 `${TAG_CLASS_NAME} gap-1`. 모양(종/줄 그은 종)이 다르므로 색만으로 구분하지 않는다.
  - `pushServices`를 안 넘기면 지금처럼 이름만(상세 `InfoSheet`의 권한 태그는 그대로 둔다).
- 목록 API 응답에 관리자마다 받을 서비스가 있어야 한다(기획).

### 4-2. 계정 상세 `푸시 알림` 카드 (`admin-account-detail.tsx`)

- 자리: `서비스 권한` 카드 바로 아래. `id="push"`(맨 위 카드 링크가 여기로 온다).

```tsx
<div id="push" className="scroll-mt-20" />
<GroupHead title="푸시 알림" />
<section aria-labelledby={descId} className={`flex flex-col gap-3 px-5 py-5 md:px-7 ${CARD_CLASS_NAME}`}>
  <p className="text-sm text-[var(--muted)]" id={descId}>
    켠 서비스의 알림이 이 관리자가 푸시를 켠 기기로 가요. 바꾸면 바로 저장돼요.
  </p>
  <div className="md:max-w-md">
    <PushServiceSwitches … />
  </div>
</section>
```

- 본인 계정이어도 같다. 이 카드에 기기 관련 버튼은 없다(기기는 목록 맨 위 카드).
- 스위치는 그 관리자의 **권한 있는 서비스만**. 권한이 1개여도 보인다.
- 위 `서비스 권한`을 저장해 권한이 바뀌면 줄도 바로 바뀐다(`account.services`를 따른다).
- 불러오는 중: 카드 안 `text-sm text-[var(--muted)]` "불러오고 있어요." / 실패: `ERROR_BOX role="alert"` "푸시 알림를 불러오지 못했어요." + `SMALL_BUTTON` "다시 시도".
- 권한 칩(`ServiceToggle`, [권한 저장])과 헷갈리지 않게 여기는 스위치 줄 + 바로 저장.

### 4-3. `PushServiceSwitches` (`push-service-switches.tsx`, 새)

```ts
type PushServiceSwitchesProps = {
  services: AdminService[];   // 그 관리자의 권한 서비스. 이것만 줄로 그린다
  value: AdminService[];      // 켠 서비스
  onChange: (next: AdminService[]) => Promise<void>; // 실패하면 throw
  labelledBy: string;
};
```

```tsx
<ul aria-labelledby={labelledBy} className="flex flex-col gap-0.5 rounded-2xl bg-[var(--background)] p-1">
  <li>
    <button aria-checked={on} className={SWITCH_ROW_CLASS_NAME} disabled={saving} role="switch" type="button">
      <span className="text-[15px] font-semibold">초이돌상</span>
      <span aria-hidden="true" className={SWITCH_TRACK_CLASS_NAME}><span className={SWITCH_THUMB_CLASS_NAME} /></span>
    </button>
  </li>
</ul>
```

```ts
const SWITCH_ROW_CLASS_NAME = `group flex h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 transition hover:bg-[var(--surface)] active:bg-[var(--line)]/50 disabled:cursor-default disabled:opacity-60 ${FOCUS_CLASS_NAME}`;
const SWITCH_TRACK_CLASS_NAME = 'relative h-6 w-10 shrink-0 rounded-full bg-[var(--muted)]/40 transition-colors group-aria-checked:bg-[var(--brand)]';
const SWITCH_THUMB_CLASS_NAME = 'absolute top-0.5 left-0.5 size-5 rounded-full bg-[var(--surface)] shadow-(--shadow-sm) transition-transform group-aria-checked:translate-x-4 motion-reduce:transition-none';
```

- 줄 전체가 스위치 하나(이름이 접근 이름). `ADMIN_SERVICE_LABELS` 순.
- 누르면 바로 바꿔 그리고 저장. 요청 중 모두 `disabled`. 실패하면 되돌리고 아래 `mt-2 ERROR_BOX` "바꾸지 못했어요. 다시 눌러 주세요."
- 켬/끔은 손잡이 위치 + 트랙 색 + `aria-checked`.

## 5. 좁은 화면 (<768)

- 페이지 여백 지금 그대로 `p-4`(좌우 16). 가로 스크롤 없음.
- 맨 위 카드: `HERO` 패딩 `p-5`. 결과 줄의 링크는 다음 줄로. 기기 칸 버튼은 글 아래 2칸(`grid-cols-2`), [이 기기에서 푸시 받기]는 한 칸 전체.
- 계정 목록: 지금은 모바일 카드가 없어 표가 카드 안에서 옆으로 밀린다. 이번에 `mobileCard`를 더한다(가로 스크롤 없앰).

```ts
mobileCard: (account) => ({
  badges: <AccountLockBadge locked={account.locked} />,
  meta: account.email,
  title: <>{account.name}{account.id === admin.id ? <SelfTag /> : null}</>,
  details: [`푸시 ${pushText(account)}`],
})
```

  - `pushText`: 받는 서비스를 `·`로(`초이돌상·굿플레이스`), 없으면 `안 받음`. 권한은 상세에서 본다(카드 한 줄 규칙).
  - 카드 전체가 상세 링크(지금 규칙 그대로). 스위치를 넣지 않는다.
- 계정 상세의 `푸시 알림` 카드는 카드 폭 전체.

## 6. 기기에 뜨는 알림 (`sw.js`, 백엔드 문구)

ADR 5-2 표에서 **묶음 줄을 뺀다**. 나머지 그대로.

| 종류 | 제목 | 본문 | icon |
| --- | --- | --- | --- |
| `reservation_overdue` | 초이돌상 · 업무 완료가 필요해요 | 예약 {예약 번호} · {MM.DD HH:mm} 행사가 끝났어요. | `/images/push/choidolsang-192.png` |
| `contract_overdue` | 굿플레이스 · 계약 처리가 필요해요 | 케이스 {케이스 번호} · 잔금일 {MM.DD}이 지났어요. | `/images/push/goodplace-192.png` |
| `meeting_idle` | 굿플레이스 · 미팅 확인이 필요해요 | 케이스 {케이스 번호} · 미팅을 한 지 7일이 지났어요. | `/images/push/goodplace-192.png` |
| 시험 | 소이네 · 시험 알림 | 이 기기에서 푸시 알림을 받을 수 있어요. | 앱 아이콘 any 192 |
| 본문을 못 읽음 | 소이네 · 새 알림이 있어요 | 알림 종에서 확인해 주세요. | 앱 아이콘 any 192 |

- `badge`는 모두 `/images/push/badge-96.png`. 가운뎃점은 `·`(U+00B7) 앞뒤 한 칸.
- 아이폰은 `icon` 대신 앱 아이콘이 보인다. 제목 앞 서비스 이름이 구분 수단이다.
- `tag`는 늘 `{service}:{알림 id}`. 아침 8시에는 쌓인 알림이 하나씩 여러 개 뜬다.

## 7. 홈 화면 앱

- 이름: `name` `소이네`, `short_name` `소이네`, `metadata.appleWebApp.title` `소이네`(추천).
  - 이유: 아이콘 글자와 홈 화면 이름이 같아야 찾기 쉽다. `Soine 관리`는 아이폰 홈 화면에서 잘려 `Soine 관…`로 보인다. 세 글자면 어느 기기에서도 다 보인다.
  - 브라우저 탭 제목(`metadata.title` `Soine Backoffice`)은 이번 범위가 아니다(그대로).
- `background_color`·`theme_color` `#f4f6f9`.
- 앱 아이콘: 파란 바탕(`#094ea3`, 밝은 모드 `--brand`) + 흰 글자 `소이네`(Pretendard ExtraBold). 두 서비스 공용.
  - maskable·아이폰: 글자 폭 360/512(70%), 높이 129. 글자 상자 모서리가 가운데에서 191 → 안전 구역(반지름 205) 안.
  - any: 둥근 사각 위에 글자 폭 392/512.
  - 실제 크기 확인: 홈 화면 48~72px에서 글자 높이 약 12~18px. 굵은 글꼴이라 읽힌다(시안 ⑧ 작은 줄).
- 안드로이드 단색 배지 96: **`소` 한 글자**(추천). 상태 표시줄 24dp에서 세 글자는 뭉개지고, S는 앱 아이콘과 맞지 않는다. `소`는 앱 아이콘 첫 글자라 이어진다.

## 8. 그림 파일 (원본 → 배치)

PNG 내보내기는 개발이 한다(예: `sharp`, 크기 그대로·투명 유지). 원본 SVG는 `docs/design/web-push-assets/`에 둔다.

글자는 **글꼴 파일 없이 path(윤곽)로** 들어 있다. 만든 방법: Pretendard ExtraBold(SIL OFL 1.1, 그림으로 넣어 배포해도 된다)를
저장소에 이미 있는 Next 내장 `fontkit`로 읽어 `소이네`·`소` 윤곽을 SVG path로 바꿨다(새 패키지 설치 없음).
글자를 고치려면 같은 방법으로 다시 뽑는다. 한계: 글자 사이 간격은 글꼴 기본값 그대로(손으로 다듬지 않음).

| 원본 | 내보낼 파일 | 크기 | 쓰는 곳 |
| --- | --- | --- | --- |
| `app-icon-any.svg` | `apps/backoffice/public/images/app/app-192.png`, `app-512.png` | 192, 512 | manifest `any`, 시험·기본 알림 icon |
| `app-icon-maskable.svg` | `apps/backoffice/public/images/app/app-maskable-192.png`, `app-maskable-512.png` | 192, 512 | manifest `maskable` |
| `app-icon-maskable.svg` | `apps/backoffice/src/app/apple-icon.png` | 180 | 아이폰 홈 화면(투명 없음, 모서리는 iOS가 깎음) |
| `push-choidolsang-192.svg` | `apps/backoffice/public/images/push/choidolsang-192.png` | 192 | 초이돌상 알림 icon (기존 로고 1.5배, 로고 파일을 상대 경로로 읽음) |
| `push-goodplace-192.svg` | `apps/backoffice/public/images/push/goodplace-192.png` | 192 | 굿플레이스 알림 icon (**임시안**) |
| `badge-96.svg` | `apps/backoffice/public/images/push/badge-96.png` | 96 | 모든 알림 badge (투명 + 흰 `소`) |
| `bell-off.svg` | `apps/backoffice/public/icons/bell-off.svg` | 24 | 결과 줄, 목록 태그. `ICON_NAMES` 등록 |
| `share.svg` | `apps/backoffice/public/icons/share.svg` | 24 | 아이폰 안내. `ICON_NAMES` 등록 |

## 9. 쓰는 것·새로 필요한 것

- 기존: `HERO_CLASS_NAME`, `CARD_CLASS_NAME`, `GroupHead`, 버튼 상수(`PRIMARY`·`SECONDARY`·`DANGER`·`SMALL`·`ROW_ACTION`), `ERROR_BOX`, `TAG_CLASS_NAME`, `.guide-bullet`·`.guide-steps`, `ListTable`의 `mobileCard`, `AccountLockBadge`·`SelfTag`.
- 새: `PushDeviceCard`, `PushServiceSwitches`, `AccountServiceTags`의 `pushServices` prop, 계정 목록 `mobileCard`, 아이콘 `bell-off`·`share`.
- 없앰(이전 명세 대비): `PushSettingsDialog`, 계정 메뉴·서랍의 `푸시 알림 설정`.

## 10. 개발 작업 목록과 수락 기준

1. 그림(8절)과 아이콘 등록.
   - 수락: manifest 아이콘 4개가 열리고, maskable을 원으로 잘라도 `소이네`가 잘리지 않는다. 192·180 PNG에서 세 글자가 읽힌다.
2. 계정 페이지 맨 위 `PushDeviceCard`(3절).
   - 수락: 시안 ①②③⑤와 같다(밝게·어둡게, 390 폭 가로 스크롤 없음).
   - 수락: 결과 줄이 3-2 표 경우를 맞게 말한다. 내 받을 서비스가 모두 꺼져 있으면 `내 계정에서 켜기`가 내 상세 `#push`로 간다.
   - 수락: [이 기기에서 푸시 받기]를 누르면 허용 창이 바로 뜬다(사파리 포함). 그냥 닫으면 안내 한 줄.
   - 수락: 시험 알림 202 뒤 10초 동안 버튼이 꺼져 있다. 차단을 풀고 돌아오면 `blocked`가 `off`로 바뀐다.
3. 목록 표시(4-1)와 모바일 카드(5절).
   - 수락: `서비스 권한 · 푸시` 태그에 종/줄 그은 종이 보이고, 화면 읽기에서 "초이돌상, 푸시 받음"으로 읽힌다. 모바일 카드에 `푸시 …` 한 줄.
4. 상세 카드(4-2)·`PushServiceSwitches`(4-3).
   - 수락: 다른 관리자 상세에서 바꾸면 그 관리자 줄·그 관리자 기기 결과 줄에 같은 값이 보인다.
   - 수락: 줄은 권한 서비스만. 권한을 저장해 바꾸면 줄도 바로 바뀐다. 스위치는 Tab·Space·Enter, "초이돌상, 스위치, 켬"으로 읽힌다.
5. 알림 종 맨 아래 링크(2절). 계정 메뉴·서랍은 바꾸지 않는다. 로그아웃도 바꾸지 않는다.

## 11. 팀장에게 확인할 것

1. **목록은 보기만, 바꾸기는 상세** — 추천: 이대로. 행·카드 전체가 링크라는 지금 규칙을 지키고, 누가 무엇을 받는지는 목록 태그에서 바로 보인다.
   목록에서 바로 바꿔야 한다면 표에 스위치 열을 따로 두고 모바일 카드 규칙을 바꿔야 한다.
2. **홈 화면 앱 이름 `소이네`(name·short_name 모두)와 배지 `소`** — 추천: 둘 다 이대로. 시험·기본 알림 제목 앞도 `소이네 ·`로 맞췄다. 굿플레이스 푸시 아이콘 임시안·초이돌상 로고 1.5배(조금 흐림)는 원본이 생기면 파일만 바꾼다.
3. **관리자별 받을 서비스 저장 방식** — 추천: 관리자마다 "끈 서비스"만 저장(없으면 권한 서비스 모두 받음 → 새 계정·새 권한은 자동으로 켬).
   계정 목록·상세 응답에 받을 서비스를 넣고, 바꾸기는 `PUT /admin/accounts/{id}/push-services`(계정 관리와 같은 가드). 기획이 ADR-0027에 반영해야 한다.
