# 대시보드 화면 (초이돌상·굿플레이스)

Issue #67. 범위: `/choidolsang/dashboard`, `/goodplace/dashboard`.
기준 모양: `goodplace-style-guide.md`, `backoffice-theme.md`. 막대 모양은 `components/sales-trend-chart.tsx`·`goodplace-income-parts.tsx`(IncomeBars)를 따른다.

## 0. 이 화면이 답하는 질문

- 초이돌상: "이번 달 문의가 예약으로 얼마나 이어지고 있나, 올해 달마다 어땠나?"
- 굿플레이스: "이번 달 미팅이 계약으로 얼마나 이어지고 있나, 손님은 어디서 오나?"

카드 몇 장으로 간단히 시작한다. 앞으로 지표 카드를 더 넣을 자리라 오른쪽·아래 빈 공간이 남아도 된다. 카드는 키우지 않는다.

## 1. 메뉴

- 두 서비스 모두 **'일정' 바로 위, 메뉴 맨 위**에 '대시보드'를 둔다 (`lib/admin-menu.ts` 각 배열 첫 항목).
  - `{ href: '/choidolsang/dashboard', icon: 'layout-dashboard', label: '대시보드' }`
  - `{ href: '/goodplace/dashboard', icon: 'layout-dashboard', label: '대시보드' }`
- **서비스에 들어갔을 때 첫 화면은 지금처럼 '일정'이다.** `app/choidolsang/page.tsx`, `app/goodplace/page.tsx`의 `redirect('.../schedule')`는 바꾸지 않는다.
- 아이콘: 새 파일 `apps/backoffice/public/icons/layout-dashboard.svg` (네모 넷 모양). `chart-bar`는 이미 초이돌상 '매출'이 쓰므로 겹치지 않게 새로 만든다.
  `components/icon.tsx`의 `ICON_NAMES`에 `'layout-dashboard'`를 `'key'` 다음(가나다·알파벳 순)에 넣는다.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>
```

## 2. 페이지 틀

`app/<서비스>/dashboard/page.tsx` — 수입·매출 페이지와 같은 틀.

```tsx
export const metadata: Metadata = { title: '대시보드' };
<div className="p-4 md:px-8 md:pt-2 md:pb-8">
  <h1 className="sr-only">대시보드</h1>
  <ChoidolsangDashboard />   // 또는 GoodplaceDashboard
</div>
```

- 주소에서 읽는 값이 없으므로 `Suspense`는 필요 없다. 주소에 남길 상태도 없다(기간 이동 없음, 결정 3번).
- 제목 줄: `<PageHead title="대시보드">` + 오른쪽에 기준 문구 하나.
  `<p className="text-[13px] font-semibold text-[var(--muted)] tabular-nums">2026년 12월 기준</p>`
  (한국 시각 기준 오늘의 해·달. 불러오는 중·오류일 때도 보여도 된다.)
- 카드 격자: `<div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">`
  - `items-start`: 짧은 카드(유입 비율)가 옆 카드 높이만큼 늘어나 빈 흰 칸이 생기지 않게 한다.
  - 모바일(md 미만) 한 줄 한 카드, 좌우 16px(`p-4`), 가로 스크롤 없음.
  - md 두 칸, xl 세 칸. 두 서비스 모두 카드 2장이라 xl에서 나머지 칸은 비어 있다(의도된 빈 자리).
- 카드: `CARD_CLASS_NAME` + `p-5 md:p-6` (`rounded-[18px] bg-[var(--surface)]`, 테두리·그림자 없음, 누르지 않으므로 호버 없음).
  `HERO_CLASS_NAME`(첫 화면 큰 카드)은 쓰지 않는다. 여러 장이 나란히 놓이는 같은 급의 카드이기 때문이다.

| | 초이돌상 | 굿플레이스 |
| --- | --- | --- |
| 카드 순서 | ① 예약 전환률 ② 중복 예약률 | ① 계약 성사률 ② 유입 비율 |

## 3. 비율 카드 (예약 전환률 · 계약 성사률)

두 카드는 같은 컴포넌트 하나(`RateCard`)로 그린다. 문구만 다르다.

### 3-1. 위에서부터

```
예약 전환률                                   ← 카드 제목
30%                                           ← 이번 달 큰 수치
12월 문의 40건 중 12건 예약                    ← 분자/분모
                                              
2026년 월별                                   ← 그래프 머리
100% ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
 50% ┄┄┄┄▮┄┄▮┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
     ▮  ▮  ▮  ▮ ... ▮(이번 달 진하게)  · ·(아직 안 온 달 비움)
     1  2  3  4 ... 12
```

| 영역 | 클래스 | 문구 (초이돌상 / 굿플레이스) |
| --- | --- | --- |
| 제목 `h3` | `text-[15px] font-bold` | 예약 전환률 / 계약 성사률 |
| 큰 수치 | `mt-2 text-[36px] leading-[1.15] font-extrabold tracking-[-0.03em] tabular-nums`, `%`는 `<small className="ml-0.5 text-[22px] font-bold">` | `30%` |
| 분자/분모 | `mt-1 text-[13px] text-[var(--muted)] tabular-nums`, 분자 숫자만 `font-bold text-[var(--foreground)]` | `12월 문의 40건 중 12건 예약` / `12월 미팅 25건 중 7건 계약` |
| 그래프 묶음 | `mt-6` | |
| 그래프 머리 `h4` | `text-[13px] font-semibold text-[var(--muted)]` | `2026년 월별` |

- 큰 수치는 수입 화면의 `md:text-[44px]`로 키우지 않는다. 36px 하나로 고정(카드 여러 장 중 하나라서).
- 비율은 **반올림한 정수 %** (`Math.round(converted / total * 100)`). 결정 2번.
- 이번 달 분모가 0이면:
  - 큰 수치 자리에 `-` (`text-[36px] font-extrabold ${FAINT_CLASS_NAME}`, `%` 없음), `aria-label="없음"`은 주지 않고 아래 문구가 설명한다.
  - 분자/분모 문구: `12월 문의가 아직 없습니다` / `12월 미팅이 아직 없습니다`.
- 지난달과 비교(▲▼)는 이번에 넣지 않는다(요청 범위 밖, 나중 지표 후보).

### 3-2. 월별 막대 그래프 (새 의존성 없이 div 막대)

차트 라이브러리는 프로젝트에 없다(`apps/backoffice/package.json`). 기존 매출·수입 그래프처럼 **CSS grid + div 막대**로 그린다. SVG도 필요 없다.

- **축은 고정 0~100%** 하나. 매출처럼 "가장 큰 달 = 80%"로 늘리지 않는다(비율은 크기 자체가 의미라서, 40%가 꽉 차 보이면 안 된다).
- 막대 높이 = 그 달 비율 % 그대로 (`style={{ height: \`${rate}%\` }}`).

구조:

```tsx
<div className="mt-6">
  <h4 …>2026년 월별</h4>
  <div className="mt-3 grid grid-cols-[30px_1fr] gap-x-1.5">
    {/* 왼쪽 눈금 글자 (그림 높이와 같은 칸) */}
    <div aria-hidden="true" className={`relative h-24 text-[10px] font-semibold tabular-nums ${FAINT_CLASS_NAME}`}>
      <span className="absolute top-0 right-0 -translate-y-1/2">100%</span>
      <span className="absolute top-1/2 right-0 -translate-y-1/2">50%</span>
    </div>
    {/* 그림 칸 */}
    <ul aria-label="2026년 월별 예약 전환률" className="relative grid h-24 grid-cols-12 items-end gap-1.5 sm:gap-2.5">
      <li aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[var(--line)]" />
      <li aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--line)]" />
      <li aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-[var(--line)]" />
      {/* 달 칸 12개 (아래) */}
    </ul>
    {/* 달 글자 줄 */}
    <div aria-hidden="true" className="col-start-2 mt-1.5 grid grid-cols-12 gap-1.5 text-center text-[11px] tabular-nums sm:gap-2.5">…1~12…</div>
  </div>
</div>
```

- 그림 높이 `h-24`(96px). 매출(132px)보다 낮다 — 카드 하나 안의 보조 그림이라 이 정도면 충분하다.
- 바닥선(실선 `--line`) + 50%·100% 점선(`border-dashed --line`) 세 줄만. 다른 눈금 없음.
- 달 칸(`li`)은 `group/bar relative flex h-full justify-center items-end`, 안의 막대 `span`은 `block w-3.5 rounded-t-[5px]`.
  - 모바일 343px 화면에서 카드 안쪽 약 300px → 30px 눈금 칸 빼고 칸당 약 20px. 막대 14px가 들어간다(가로 스크롤 없음).

달마다 네 가지 상태:

| 상태 | 막대 | 달 글자 | 포커스·툴팁 |
| --- | --- | --- | --- |
| 지난 달, 분모 > 0 | `bg-[var(--brand)]/35`, 0%면 `h-0.5`(2px) 최소 막대 | `font-semibold ${FAINT}` | 있음 |
| 이번 달, 분모 > 0 | `bg-[var(--brand)]` | `font-extrabold text-[var(--brand)]` | 있음 |
| 분모 0 (지난 달·이번 달) | 막대 없음. 바닥에 `text-[11px] ${FAINT}` 글자 `-` | 위와 같음 | 있음 (`문의 없음`) |
| 아직 안 온 달 | 아무것도 없음 | `font-semibold ${FAINT} opacity-50` | 없음 (`tabIndex` 없음, `aria-hidden`) |

- 0%(막대 2px)와 분모 0(`-`)을 모양으로 나눈다. 색만으로 구분하지 않는다.
- 이번 달은 막대 색 + 달 글자 굵기·색 두 가지로 표시한다.
- 호버: 막대 `group-hover/bar:bg-[var(--brand-hover)]`. 누르는 동작은 없다(결정 4번). 그래서 `cursor-pointer`를 두지 않는다(`cursor-default`).

툴팁 (매출 그래프와 같은 모양):

- `pointer-events-none absolute z-10 hidden rounded-[10px] bg-[var(--foreground)] px-2.5 py-[7px] text-xs whitespace-nowrap text-[var(--surface)] tabular-nums group-hover/bar:block group-focus/bar:block`
- 위치: `bottom: calc(${rate}% + 6px)`, 1~6월은 `left: -8px`, 7~12월은 `right: -8px` (카드 밖으로 안 나가게). 분모 0이면 `bottom: 18px`.
- 내용: 첫 줄 `<b className="block text-[13px]">3월 30%</b>`, 둘째 줄 `문의 40건 중 12건`. 이번 달은 첫 줄 `12월 30% · 진행 중`. 분모 0이면 첫 줄 `3월 -`, 둘째 줄 `문의 없음`.
- 다크 모드: `foreground` 바탕 + `surface` 글자라 자동으로 뒤집힌다(테마 문서 1절).

### 3-3. 접근성

- 값이 있는 달 칸(`li`)에 `tabIndex={0}` + `aria-label`을 단다. 키보드 Tab·모바일 탭으로 포커스되면 툴팁이 뜬다(`group-focus/bar:block`).
  포커스 링: `${FOCUS_CLASS_NAME} rounded-md`.
  - `aria-label` 예: `2026년 3월 예약 전환률 30%, 문의 40건 중 12건` / `2026년 12월 계약 성사률 28%, 미팅 25건 중 7건, 진행 중` / `2026년 2월 문의 없음`.
- 막대·눈금·달 글자·툴팁은 모두 `aria-hidden="true"`. 화면 읽기는 `li`의 `aria-label`만 읽는다.
- 이번 달은 `aria-current="date"`.
- 따로 숨은 표(`sr-only table`)는 두지 않는다. 같은 정보를 두 번 읽히지 않게 `li` 라벨로 대신한다.

### 3-4. 중복 예약률 카드 (초이돌상, 2026-12-02 추가)

초이돌상 두 번째 카드(`DuplicateRateCard`). 예약 전환률 카드와 같은 모양·막대·접근성 규칙을 따르고 아래만 다르다.

- 정의: 그 달 문의 중 거절 사유 종류가 일정 중복(`rejectionCategory = schedule_conflict`)인 문의 수 ÷ 그 달 문의 중 예약 전환 수
  (2026-12-02 개정, ADR-0025). 가격·지역·연락 끊김·기타로 거절한 문의는 세지 않는다. 100%를 넘을 수 있다.
  달 기준·전환 정의는 예약 전환률과 같다. 응답 `conversion.months[].duplicateRejected`를 쓴다.
- 머리 줄: `flex items-baseline justify-between gap-3`, 제목 `중복 예약률` 옆에 `text-[13px] ${FAINT}` 글자 `거절 사유가 '일정 중복'인 문의만`.
- 보조 문구: `12월 예약 9건 대비 일정 중복 거절 4건`(거절 숫자만 굵게). 전환 0이면 큰 수치 `-`, 문구는 일정 중복 거절도 없으면 `12월 예약이 아직 없습니다`, 있으면 `12월 예약 0건 대비 일정 중복 거절 4건`.
- 축: 0~100%가 기본이고, 올해 어떤 달이 100%를 넘으면 위끝을 그 최댓값을 50 단위로 올린 값(예: 133% → 150%)으로 늘린다. 가운데 점선은 위끝의 절반. 막대 높이 = 비율 ÷ 위끝.
- 툴팁 둘째 줄·`aria-label`: `예약 9건 대비 일정 중복 거절 4건` (예: `2026년 3월 중복 예약률 44%, 예약 9건 대비 일정 중복 거절 4건`). 전환 0인 달은 `예약 없음`(일정 중복 거절이 있으면 `예약 없음, 일정 중복 거절 2건`).

## 4. 유입 비율 카드 (굿플레이스)

그래프 없이 **가로 누적 막대 한 줄 + 범례 목록**.

```
유입 비율                         전체 미팅 120건
[■■■■■■■■■■■■■■■■|▨▨▨▨▨▨▨▨▨|░░░░░]
● 네이버부동산              52%   62건
● 인스타그램                30%   36건
● 기타                      18%   22건
```

| 영역 | 클래스 |
| --- | --- |
| 머리 줄 | `flex items-baseline justify-between gap-3` |
| 제목 `h3` | `text-[15px] font-bold` — `유입 비율` |
| 전체 수 | `text-[13px] ${FAINT} tabular-nums` — `전체 미팅 120건` |
| 누적 막대 | `aria-hidden="true"`, `mt-4 flex h-3 w-full gap-0.5 overflow-hidden rounded-full` |
| 조각 | `h-full min-w-1` + 색, `style={{ width: \`${share}%\` }}`. 건수 0인 경로는 조각을 그리지 않는다 |
| 범례 `ul` | `aria-label="유입 경로별 미팅"`, `mt-4 grid gap-2.5` |
| 범례 줄 `li` | `grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 text-sm` |
| 점 | `size-2 rounded-full` + 조각과 같은 색 |
| 이름 | `font-semibold` |
| 비율 | `w-11 text-right font-bold tabular-nums` |
| 건수 | `w-12 text-right text-[13px] ${FAINT} tabular-nums` |

- 조각 사이 `gap-0.5`(2px)는 카드 바탕(`surface`)이 보이는 틈이라 색이 비슷해도 경계가 보인다.
- 색 (역할별 고정, 순서도 고정: 네이버부동산 → 인스타그램 → 기타):

  | 경로 | 색 |
  | --- | --- |
  | 네이버부동산 `naver_land` | `bg-[var(--brand)]` |
  | 인스타그램 `instagram` | `bg-[var(--brand)]/45` |
  | 기타 `other` | `bg-[var(--muted)]/35` |

  새 색을 만들지 않는다. 다크에서도 같은 토큰이라 그대로 맞는다. 색 외에 범례 글자(이름·%·건수)로 값을 모두 알린다.
- 비율은 반올림 정수 %. 합이 99·101%가 될 수 있다(결정 2번).
- 건수 0인 경로: 범례 줄은 남기고 `0%`·`0건`을 `${FAINT}`로.
- 미팅이 하나도 없으면: 누적 막대 자리에 `h-3 w-full rounded-full bg-[var(--background)]`, 범례 대신 `mt-3 text-[13px] text-[var(--muted)]` 문구 `아직 미팅이 없습니다`. 전체 수는 `전체 미팅 0건`.
- 기간 제한 없음(전체 미팅). 머리 줄의 `전체 미팅 120건`이 기준을 말해 준다. 따로 설명 문단은 두지 않는다.
- '기타'의 직접 입력 내용(`inflowSourceDetail`)은 나누지 않는다.

## 5. 불러오기·오류

화면 하나에 요청 하나(`GET /admin/<서비스>/dashboard`). 카드별로 따로 불러오지 않는다.

| 상태 | 보이는 것 |
| --- | --- |
| 불러오는 중 | 카드 격자 자리에 `<Notice text="대시보드를 불러오고 있습니다." />` |
| 오류 | `<ErrorNotice text="대시보드를 불러오지 못했습니다." onRetry={다시 불러오기} />` |
| 데이터 없음 | 화면 단위 빈 안내는 없다. 카드마다 분모 0 처리(3-1, 3-2, 4절)로 보여 준다 |
| 권한 없음(403) | 지금 다른 화면과 같은 처리(셸·`admin-service-gate`가 막는다) |

- 첫 진입 때 한 번 불러온다. 자동 새로 고침 없음.

## 6. 쓰는 것 / 새로 만드는 것

| 쓰는 것 (있음) | 위치 |
| --- | --- |
| `PageHead`, `Notice`, `ErrorNotice` | `components/page-parts.tsx` |
| `CARD_CLASS_NAME`, `FAINT_CLASS_NAME`, `FOCUS_CLASS_NAME` | `lib/ui.ts` |
| 막대·툴팁 모양 | `components/sales-trend-chart.tsx` 참고 |
| 토큰 | `--surface`, `--background`, `--foreground`, `--muted`, `--line`, `--brand`, `--brand-hover` |

| 새로 만드는 것 | 설명 |
| --- | --- |
| `public/icons/layout-dashboard.svg` + `ICON_NAMES` 등록 | 메뉴 아이콘 |
| `components/dashboard-parts.tsx` | `RateCard`(비율 카드 + 월별 막대), `InflowCard`(누적 막대 + 범례). 두 서비스가 같이 쓴다 |
| `components/choidolsang-dashboard.tsx`, `components/goodplace-dashboard.tsx` | 불러오기·상태 처리 + 카드 격자 |
| `app/choidolsang/dashboard/page.tsx`, `app/goodplace/dashboard/page.tsx` | 페이지 |

API 응답 모양 제안(기획·개발이 계약에서 확정): 비율은 **건수만** 내려 주고 %는 화면에서 계산한다.

```jsonc
// GET /admin/choidolsang/dashboard
{ "year": 2026, "month": 12,
  "conversion": { "months": [ { "month": 1, "total": 40, "converted": 12 }, … 이번 달까지만 ] } }
// GET /admin/goodplace/dashboard
{ "year": 2026, "month": 12,
  "closing": { "months": [ { "month": 1, "total": 25, "converted": 7 }, … ] },
  "inflow": { "naverLand": 62, "instagram": 36, "other": 22 } }
```

- 이번 달 수치 = `months`에서 `month`가 이번 달인 항목. 이번 달 뒤의 달은 응답에 없고, 화면은 "아직 안 온 달"로 그린다.
- `year`·`month`는 서버의 한국 시각 오늘. 제목 옆 `2026년 12월 기준`도 이 값으로 쓴다(브라우저 시계에 기대지 않는다).

## 7. 개발 작업 목록과 수락 기준

1. 아이콘 `layout-dashboard.svg` 추가, `ICON_NAMES` 등록.
2. `ADMIN_MENUS` 두 서비스 첫 항목에 '대시보드' 추가. 서비스 첫 화면 redirect는 `schedule` 그대로.
3. 페이지 두 개, 화면 컴포넌트 두 개, 공용 `dashboard-parts.tsx`.
4. `RateCard`: 큰 수치·분자/분모 문구·0~100% 고정 축 막대·네 가지 달 상태·툴팁·`li` 포커스와 `aria-label`.
5. `InflowCard`: 누적 막대(2px 틈)·범례 3줄·0건·미팅 없음 처리.
6. 불러오는 중·오류(다시 시도).

수락 기준

- [ ] 두 서비스 메뉴 맨 위에 '대시보드'(아이콘 포함)가 있고, 서비스에 처음 들어가면 여전히 '일정'이 열린다.
- [ ] 분모 0인 달은 막대 대신 `-`, 0%인 달은 2px 막대, 아직 안 온 달은 비어 있고 포커스되지 않는다.
- [ ] 이번 달 분모 0이면 큰 수치가 `-`이고 "…아직 없습니다" 문구가 나온다.
- [ ] 막대 높이가 비율 그대로다(50% 달이 점선 50%에 닿는다).
- [ ] 마우스 호버와 키보드 Tab(모바일 탭) 모두에서 툴팁이 뜨고, 1월·12월 툴팁이 카드 밖으로 나가지 않는다.
- [ ] 화면 읽기에서 각 달이 "2026년 3월 예약 전환률 30%, 문의 40건 중 12건"처럼 읽힌다.
- [ ] 유입 비율: 세 경로 이름·%·건수가 글자로 보이고, 건수 0 경로는 막대 조각이 없다.
- [ ] 375px 폭에서 가로 스크롤 없음, md 두 칸·xl 세 칸 격자, 카드가 옆 카드 높이로 늘어나지 않는다.
- [ ] 라이트·다크 모두 새 색 없이 토큰만 쓰고, 막대·점선·툴팁이 보인다.

## 8. 팀장에게 확인할 것

1. **카드 순서(굿플레이스)**: 사용자는 유입 비율을 먼저 말했지만, 주 지표인 계약 성사률을 첫 카드로 두는 것을 추천한다. 그래프가 있는 카드가 왼쪽 위에 있어야 자리가 안정적이다.
2. **비율 반올림**: 정수 % 추천(건수가 수십 건이라 소수점은 의미가 적다). 소수 한 자리가 필요하면 알려 달라.
3. **기간 이동**: 이번에는 "올해·이번 달"만 보여 주고 기간 이동(지난해 보기)은 넣지 않는 것을 추천. 그래서 주소에 남길 값도 없다. 1월에는 막대가 한 개뿐인 점을 받아들일지 확인.
4. **막대 누르기**: 막대를 눌러 그 달 문의·미팅 목록으로 가는 동작은 넣지 않는 것을 추천(목록에 달 거르기가 없어서 새 작업이 커진다). 나중 지표 작업 때 함께 검토.
5. **도움말**: `PageHead`의 도움말 버튼은 설명 글이 있어야 보인다. 대시보드 설명 글(지표 계산 기준 두세 줄)을 사용 설명서에 넣을지 — 계산 기준이 헷갈릴 수 있어 넣는 것을 추천(기획 담당이 문구 작성).
