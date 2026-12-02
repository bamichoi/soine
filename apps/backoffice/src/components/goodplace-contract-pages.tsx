'use client';

import { useSearchParams } from 'next/navigation';
import { CopyCodeButton } from '@/components/copy-code-button';
import { DataLoader } from '@/components/data-loader';
import { GoodplaceContractForm } from '@/components/goodplace-contract-form';
import { GoodplaceStatusBadge } from '@/components/goodplace-status-badge';
import {
  type ListColumn,
  type ListHiddenFilter,
  type ListMobileCard,
  type ListSummaryContext,
  ListTable,
} from '@/components/list-table';
import { Notice } from '@/components/page-parts';
import { StatusBadge } from '@/components/status-badge';
import { formatInquiryDate } from '@/lib/choidolsang-inquiries-api';
import {
  CONTRACT_NEEDS_ACTION,
  CONTRACT_NEEDS_PARAM,
  type ContractListResponse,
  type ContractSummary,
  getContract,
  getMeeting,
  listContracts,
  NEEDS_ACTION_LABEL,
} from '@/lib/goodplace-cases-api';
import { formatManwon } from '@/lib/goodplace-format';
import { parseRouteCode } from '@/lib/goodplace-route';
import { readScheduleDate } from '@/lib/goodplace-schedule-links';
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUSES } from '@/lib/goodplace-status';
import { TEXT_BUTTON_CLASS_NAME } from '@/lib/ui';

const COLUMNS: ListColumn<ContractSummary>[] = [
  { key: 'case', label: '케이스 번호', render: () => null },
  {
    firstOrder: 'desc',
    key: 'contractedOn',
    sortField: 'contractedOn',
    label: '계약일',
    render: (c) => <span className="tabular-nums">{formatInquiryDate(c.contractedOn)}</span>,
  },
  {
    key: 'customer',
    sortField: 'customer',
    label: '임차인',
    render: (c) => <span className="font-semibold whitespace-nowrap">{c.customer.name}</span>,
  },
  {
    key: 'listing',
    sortField: 'listing',
    label: '대상 매물',
    render: (c) => (
      <p className="max-w-[22rem] truncate text-[var(--muted)]" title={c.listing.name}>
        {c.listing.name}
      </p>
    ),
  },
  {
    align: 'right',
    firstOrder: 'desc',
    key: 'commission',
    sortField: 'commission',
    label: '수수료',
    render: (c) => <span className="font-bold">{formatManwon(c.commission)}</span>,
  },
  {
    align: 'right',
    firstOrder: 'desc',
    key: 'balance',
    sortField: 'balance',
    label: '잔금',
    render: (c) => formatManwon(c.balance),
  },
  {
    firstOrder: 'asc',
    key: 'balanceDueOn',
    sortField: 'balanceDueOn',
    label: '잔금일',
    render: (c) => <span className="tabular-nums">{formatInquiryDate(c.balanceDueOn)}</span>,
  },
  {
    key: 'status',
    sortField: 'status',
    label: '상태',
    // 잔금일이 지난 계약예정 계약은 상태 옆에 '처리 필요'를 붙인다(색만으로 구분하지 않는다).
    render: (c) => (
      <span className="flex items-center gap-1.5">
        <GoodplaceStatusBadge label={CONTRACT_STATUS_LABELS[c.status]} status={c.status} />
        {c.needsAction ? <StatusBadge label={NEEDS_ACTION_LABEL} tone="idle" /> : null}
      </span>
    ),
  },
];

const STATUS_OPTIONS = CONTRACT_STATUSES.map((value) => ({
  label: CONTRACT_STATUS_LABELS[value],
  value,
}));

const HIDDEN_FILTERS: ListHiddenFilter[] = [
  { param: CONTRACT_NEEDS_PARAM, values: [CONTRACT_NEEDS_ACTION] },
];

/** 계약 처리가 필요한 행: 옅은 warning 바탕 */
function getRowClassName(c: ContractSummary): string {
  return c.needsAction ? 'bg-[var(--warning-soft)]/50' : '';
}

/** 모바일 카드: 번호·계약일·상태(처리 필요) / 대상 매물 / 임차인·수수료·잔금·잔금일 */
function getMobileCard(c: ContractSummary): ListMobileCard {
  return {
    badges: (
      <>
        <GoodplaceStatusBadge label={CONTRACT_STATUS_LABELS[c.status]} status={c.status} />
        {c.needsAction ? <StatusBadge label={NEEDS_ACTION_LABEL} tone="idle" /> : null}
      </>
    ),
    details: [
      `임차인 ${c.customer.name}`,
      <span className="font-bold text-[var(--foreground)]" key="commission">
        수수료 {formatManwon(c.commission)}
      </span>,
      `잔금 ${formatManwon(c.balance)}`,
      `잔금일 ${formatInquiryDate(c.balanceDueOn)}`,
    ],
    isHighlighted: c.needsAction,
    meta: `계약일 ${formatInquiryDate(c.contractedOn)}`,
    title: c.listing.name,
  };
}

/** 표 위 안내 줄: 'N건 계약 처리 필요' + 이것만 보기 / 전체 보기 */
function NeedsActionSummary({
  data,
  filters,
  setFilter,
}: ListSummaryContext<ContractListResponse>) {
  const isFiltered = filters[CONTRACT_NEEDS_PARAM] === CONTRACT_NEEDS_ACTION;

  if (!isFiltered && data.needsActionCount === 0) {
    return null;
  }

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[14px] bg-[var(--warning-soft)] px-4 py-2.5 text-sm">
      <p className="min-w-0">
        <strong className="font-bold text-[var(--warning)]">
          {data.needsActionCount.toLocaleString()}건 계약 처리 필요
        </strong>
        <span className="ml-2 text-[var(--muted)]">
          {isFiltered
            ? '계약 처리가 필요한 계약만 보고 있어요.'
            : '잔금일이 지났는데 아직 계약예정인 계약이에요. 목록 맨 위에 있어요.'}
        </span>
      </p>
      <button
        className={TEXT_BUTTON_CLASS_NAME}
        onClick={() => setFilter(CONTRACT_NEEDS_PARAM, isFiltered ? null : CONTRACT_NEEDS_ACTION)}
        type="button"
      >
        {isFiltered ? '전체 보기' : '이것만 보기'}
      </button>
    </div>
  );
}

export function GoodplaceContractTable() {
  return (
    <ListTable
      columns={COLUMNS}
      emptyText="아직 계약이 없습니다. 미팅 상세에서 계약 진행을 눌러 만들어 주세요."
      hiddenFilters={HIDDEN_FILTERS}
      load={listContracts}
      minWidth="68rem"
      mobileCard={getMobileCard}
      rowClassName={getRowClassName}
      rowLink={(c) => ({
        extra: <CopyCodeButton code={c.caseCode} label="케이스 번호" />,
        href: `/goodplace/contracts/${c.id}`,
        label: `계약 ${c.listing.name} 상세 보기`,
        text: c.caseCode,
      })}
      defaultSort={{ field: 'contractedOn', order: 'desc' }}
      searchFields={[
        { label: '케이스 번호', value: 'caseCode' },
        { label: '임차인', value: 'customer' },
        { label: '대상 매물', value: 'listing' },
        { label: '임대인', value: 'landlord' },
      ]}
      statusOptions={STATUS_OPTIONS}
      summary={NeedsActionSummary}
      title="계약"
      unit="건"
    />
  );
}

export function GoodplaceNewContract() {
  const searchParams = useSearchParams();
  const meetingCode = parseRouteCode(searchParams.get('meeting') ?? '');
  const listingCode = parseRouteCode(searchParams.get('listing') ?? '');
  // 일정 날짜 모달의 [새 계약]에서 오면 ?date=. 틀리면 없는 것처럼 둔다.
  const contractedOn = readScheduleDate(searchParams.get('date'));

  if (!meetingCode) {
    return <Notice text="계약은 미팅 상세의 계약 진행에서 만들 수 있습니다." />;
  }

  return (
    <DataLoader load={getMeeting} loadKey={meetingCode} noun="미팅">
      {(meeting) =>
        meeting.canStartContract ? (
          <GoodplaceContractForm
            initialContractedOn={contractedOn}
            initialListingCode={listingCode}
            meeting={meeting}
            mode="create"
          />
        ) : (
          <Notice text="이 미팅은 지금 계약을 만들 수 없는 상태입니다." />
        )
      }
    </DataLoader>
  );
}

export function GoodplaceContractEdit({ id }: { id: string }) {
  return (
    <DataLoader load={getContract} loadKey={id} noun="계약">
      {(contract) =>
        contract.status === 'contracting' ? (
          <GoodplaceContractForm contract={contract} mode="edit" />
        ) : (
          <Notice text="계약예정인 계약만 고칠 수 있습니다." />
        )
      }
    </DataLoader>
  );
}
