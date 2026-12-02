'use client';

import { CopyCodeButton } from '@/components/copy-code-button';
import {
  type ListColumn,
  type ListHiddenFilter,
  type ListMobileCard,
  type ListSelectFilter,
  type ListSummaryContext,
  ListTable,
} from '@/components/list-table';
import { ReservationStatusBadge } from '@/components/reservation-status-badge';
import { StatusBadge } from '@/components/status-badge';
import { formatSeoulDateTime } from '@/lib/choidolsang-inquiries-api';
import {
  ASSIGNEE_FILTER_NONE,
  ASSIGNEE_UNSET_LABEL,
  formatAssignees,
  listReservations,
  NEEDS_COMPLETION_LABEL,
  RESERVATION_ASSIGNEE_LABELS,
  RESERVATION_ASSIGNEES,
  RESERVATION_NEEDS_COMPLETION,
  RESERVATION_NEEDS_PARAM,
  RESERVATION_STATUS_LABELS,
  RESERVATION_STATUSES,
  type Reservation,
  type ReservationListResponse,
} from '@/lib/choidolsang-reservations-api';
import { formatWon } from '@/lib/money';
import { FAINT_CLASS_NAME, TEXT_BUTTON_CLASS_NAME } from '@/lib/ui';

/** 상태 배지. 행사 일시가 지난 예약중 예약은 '완료 필요'를 붙인다(색만으로 구분하지 않는다). */
function ReservationStatusBadges({ reservation }: { reservation: Reservation }) {
  return (
    <>
      <ReservationStatusBadge status={reservation.status} />
      {reservation.needsCompletion ? (
        <StatusBadge label={NEEDS_COMPLETION_LABEL} tone="idle" />
      ) : null}
    </>
  );
}

const COLUMNS: ListColumn<Reservation>[] = [
  { key: 'code', label: '예약 번호', render: () => null },
  {
    firstOrder: 'desc',
    key: 'eventAt',
    label: '행사 일시',
    render: (r) => (
      <span className="whitespace-nowrap tabular-nums">{formatSeoulDateTime(r.eventAt)}</span>
    ),
    sortField: 'eventAt',
  },
  {
    key: 'customerName',
    label: '예약자',
    render: (r) => <span className="whitespace-nowrap">{r.customerName}</span>,
    sortField: 'customerName',
  },
  {
    key: 'babyName',
    label: '아기 이름',
    render: (r) => <span className="whitespace-nowrap">{r.babyName}</span>,
    sortField: 'babyName',
  },
  {
    key: 'concept',
    label: '돌상 컨셉',
    render: (r) => (
      <p className="max-w-[22rem] truncate" title={r.concept.name}>
        {r.concept.name}
      </p>
    ),
    sortField: 'concept',
  },
  {
    align: 'right',
    firstOrder: 'desc',
    key: 'totalAmount',
    label: '최종 결제 금액',
    render: (r) => formatWon(r.totalAmount),
    sortField: 'totalAmount',
  },
  {
    key: 'assignees',
    label: '담당자',
    // 담당자 도입 전 예약은 비어 있어 '미정'으로 보인다.
    render: (r) => (
      <span className={`whitespace-nowrap ${r.assignees.length > 0 ? '' : FAINT_CLASS_NAME}`}>
        {formatAssignees(r.assignees) ?? ASSIGNEE_UNSET_LABEL}
      </span>
    ),
  },
  {
    key: 'status',
    label: '상태',
    render: (r) => (
      <span className="flex items-center gap-1.5">
        <ReservationStatusBadges reservation={r} />
      </span>
    ),
    sortField: 'status',
  },
];

const STATUS_OPTIONS = RESERVATION_STATUSES.map((value) => ({
  label: RESERVATION_STATUS_LABELS[value],
  value,
}));

// 담당자 필터: 그 사람이 들어 있는 예약(둘이 함께 맡은 예약 포함), 미정은 담당자가 빈 예약
const SELECT_FILTERS: ListSelectFilter[] = [
  {
    allLabel: '담당자 전체',
    label: '담당자',
    options: [
      ...RESERVATION_ASSIGNEES.map((value) => ({
        label: RESERVATION_ASSIGNEE_LABELS[value],
        value,
      })),
      { label: ASSIGNEE_UNSET_LABEL, value: ASSIGNEE_FILTER_NONE },
    ],
    param: 'assignee',
  },
];

const HIDDEN_FILTERS: ListHiddenFilter[] = [
  { param: RESERVATION_NEEDS_PARAM, values: [RESERVATION_NEEDS_COMPLETION] },
];

/** 업무 완료가 필요한 행: 옅은 warning 바탕 */
function getRowClassName(r: Reservation): string {
  return r.needsCompletion ? 'bg-[var(--warning-soft)]/50' : '';
}

/** 모바일 카드: 번호·행사 일시·상태 / 예약자 / 돌상 컨셉·아기 이름·최종 결제 금액·담당자 */
function getMobileCard(r: Reservation): ListMobileCard {
  const assignees = formatAssignees(r.assignees);

  return {
    badges: <ReservationStatusBadges reservation={r} />,
    details: [
      r.concept.name,
      `아기 ${r.babyName}`,
      formatWon(r.totalAmount),
      `담당 ${assignees ?? ASSIGNEE_UNSET_LABEL}`,
    ],
    isHighlighted: r.needsCompletion,
    meta: `행사 ${formatSeoulDateTime(r.eventAt)}`,
    title: r.customerName,
  };
}

/** 표 위 안내 줄: 'N건 업무 완료 필요' + 그것만 보기 / 전체 보기 */
function NeedsCompletionSummary({
  data,
  filters,
  setFilter,
}: ListSummaryContext<ReservationListResponse>) {
  const isFiltered = filters[RESERVATION_NEEDS_PARAM] === RESERVATION_NEEDS_COMPLETION;

  if (!isFiltered && data.needsCompletionCount === 0) {
    return null;
  }

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[14px] bg-[var(--warning-soft)] px-4 py-2.5 text-sm">
      <p className="min-w-0">
        <strong className="font-bold text-[var(--warning)]">
          {data.needsCompletionCount.toLocaleString()}건 업무 완료 필요
        </strong>
        <span className="ml-2 text-[var(--muted)]">
          {isFiltered
            ? '업무 완료가 필요한 예약만 보고 있어요.'
            : '행사 일시가 지났는데 아직 예약중인 예약이에요. 목록 맨 위에 있어요.'}
        </span>
      </p>
      <button
        className={TEXT_BUTTON_CLASS_NAME}
        onClick={() =>
          setFilter(RESERVATION_NEEDS_PARAM, isFiltered ? null : RESERVATION_NEEDS_COMPLETION)
        }
        type="button"
      >
        {isFiltered ? '전체 보기' : '이것만 보기'}
      </button>
    </div>
  );
}

// 예약 목록. 예약은 일정에서 만들므로 여기에는 추가 버튼이 없다(ADR-0028).
export function ChoidolsangReservationTable() {
  return (
    <ListTable
      columns={COLUMNS}
      defaultSort={{ field: 'eventAt', order: 'desc' }}
      emptyText="아직 예약이 없습니다. 일정에서 날짜를 눌러 돌잔치 예약 일정을 등록해 주세요."
      hiddenFilters={HIDDEN_FILTERS}
      load={listReservations}
      minWidth="64rem"
      mobileCard={getMobileCard}
      rowClassName={getRowClassName}
      rowLink={(r, listQuery) => ({
        extra: <CopyCodeButton code={r.code} label="예약 번호" />,
        href: `/choidolsang/reservations/${r.code}${listQuery}`,
        label: `예약 ${r.code} 상세 보기`,
        text: r.code,
      })}
      searchFields={[
        { label: '예약 번호', value: 'code' },
        { label: '예약자', value: 'customerName' },
        { label: '예약자 연락처', value: 'customerPhone' },
        { label: '아기 이름', value: 'babyName' },
        { label: '돌상 컨셉', value: 'concept' },
        { label: '행사 장소', value: 'eventLocation' },
      ]}
      selectFilters={SELECT_FILTERS}
      statusOptions={STATUS_OPTIONS}
      summary={NeedsCompletionSummary}
      title="예약"
      unit="건"
    />
  );
}
