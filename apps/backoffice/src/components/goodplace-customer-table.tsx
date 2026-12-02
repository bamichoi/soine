'use client';

import { CopyCodeButton } from '@/components/copy-code-button';
import { type ListColumn, type ListMobileCard, ListTable } from '@/components/list-table';
import { formatInquiryDate } from '@/lib/choidolsang-inquiries-api';
import {
  type GoodplaceCustomerSummary,
  listGoodplaceCustomers,
} from '@/lib/goodplace-customers-api';
import { formatPhone } from '@/lib/phone';

const COLUMNS: ListColumn<GoodplaceCustomerSummary>[] = [
  { key: 'code', label: '고객 번호', render: () => null },
  {
    key: 'name',
    label: '이름',
    render: (c) => <span className="font-semibold whitespace-nowrap">{c.name}</span>,
    sortField: 'name',
  },
  {
    key: 'phone',
    label: '연락처',
    render: (c) => <span className="whitespace-nowrap tabular-nums">{formatPhone(c.phone)}</span>,
    sortField: 'phone',
  },
  {
    firstOrder: 'desc',
    key: 'meetingCount',
    label: '미팅',
    render: (c) => <span className="whitespace-nowrap tabular-nums">{c.meetingCount}건</span>,
    sortField: 'meetingCount',
  },
  {
    firstOrder: 'desc',
    key: 'createdAt',
    label: '등록일',
    render: (c) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatInquiryDate(c.createdAt.slice(0, 10))}
      </span>
    ),
    sortField: 'createdAt',
  },
];

/** 모바일 카드: 번호·등록일 / 이름 / 연락처·미팅 건수. 상태가 없어 배지는 두지 않는다. */
function getMobileCard(c: GoodplaceCustomerSummary): ListMobileCard {
  return {
    details: [formatPhone(c.phone), `미팅 ${c.meetingCount}건`],
    meta: `등록일 ${formatInquiryDate(c.createdAt.slice(0, 10))}`,
    title: c.name,
  };
}

export function GoodplaceCustomerTable() {
  return (
    <ListTable
      addLink={{ href: '/goodplace/customers/new', label: '새 고객' }}
      columns={COLUMNS}
      defaultSort={{ field: 'createdAt', order: 'desc' }}
      emptyText="아직 등록된 고객이 없습니다."
      load={listGoodplaceCustomers}
      minWidth="40rem"
      mobileCard={getMobileCard}
      rowLink={(c) => ({
        extra: <CopyCodeButton code={c.code} label="고객 번호" />,
        href: `/goodplace/customers/${c.code}`,
        label: `고객 ${c.name} 상세 보기`,
        text: c.code,
      })}
      searchFields={[
        { label: '이름', value: 'name' },
        { label: '연락처', value: 'phone' },
        { label: '고객 번호', value: 'code' },
      ]}
      title="고객"
      unit="명"
    />
  );
}
