'use client';

import { useSearchParams } from 'next/navigation';
import { CopyCodeButton } from '@/components/copy-code-button';
import { DataLoader } from '@/components/data-loader';
import { GoodplaceMeetingForm } from '@/components/goodplace-meeting-form';
import { GoodplaceStatusBadge } from '@/components/goodplace-status-badge';
import { type ListColumn, type ListMobileCard, ListTable } from '@/components/list-table';
import { formatSeoulDateTime } from '@/lib/choidolsang-inquiries-api';
import { getMeeting, listMeetings, type MeetingSummary } from '@/lib/goodplace-cases-api';
import { formatManwon } from '@/lib/goodplace-format';
import { readScheduleDate } from '@/lib/goodplace-schedule-links';
import { MEETING_STATUS_LABELS, MEETING_STATUSES } from '@/lib/goodplace-status';
import { formatPhone } from '@/lib/phone';
import { EMPTY_VALUE } from '@/lib/ui';

const COLUMNS: ListColumn<MeetingSummary>[] = [
  { key: 'code', label: '케이스 번호', render: () => null },
  {
    firstOrder: 'desc',
    key: 'meetAt',
    sortField: 'meetAt',
    label: '첫 미팅',
    render: (c) => (
      <span className="whitespace-nowrap tabular-nums">{formatSeoulDateTime(c.meetAt)}</span>
    ),
  },
  {
    key: 'nextMeetAt',
    label: '다음 미팅',
    render: (c) =>
      c.nextMeetAt ? (
        <span className="whitespace-nowrap tabular-nums">{formatSeoulDateTime(c.nextMeetAt)}</span>
      ) : (
        EMPTY_VALUE
      ),
  },
  {
    key: 'title',
    sortField: 'title',
    label: '제목',
    render: (c) => (
      <p className="max-w-[22rem] truncate font-semibold" title={c.title}>
        {c.title}
      </p>
    ),
  },
  {
    key: 'customer',
    sortField: 'customer',
    label: '고객',
    render: (c) => <span className="font-semibold whitespace-nowrap">{c.customer.name}</span>,
  },
  {
    key: 'phone',
    label: '연락처',
    render: (c) => (
      <span className="whitespace-nowrap tabular-nums">{formatPhone(c.customer.phone)}</span>
    ),
  },
  {
    key: 'area',
    sortField: 'interestArea',
    label: '관심 상권',
    render: (c) =>
      c.interestArea ? <span className="whitespace-nowrap">{c.interestArea}</span> : EMPTY_VALUE,
  },
  {
    key: 'business',
    sortField: 'desiredBusiness',
    label: '희망 업종',
    render: (c) =>
      c.desiredBusiness ? (
        <span className="whitespace-nowrap">{c.desiredBusiness}</span>
      ) : (
        EMPTY_VALUE
      ),
  },
  {
    align: 'right',
    key: 'budget',
    label: '예산',
    render: (c) =>
      c.budget === null ? EMPTY_VALUE : <span className="font-bold">{formatManwon(c.budget)}</span>,
  },
  {
    key: 'status',
    sortField: 'status',
    label: '상태',
    render: (c) => (
      <GoodplaceStatusBadge label={MEETING_STATUS_LABELS[c.status]} status={c.status} />
    ),
  },
];

const STATUS_OPTIONS = MEETING_STATUSES.map((value) => ({
  label: MEETING_STATUS_LABELS[value],
  value,
}));

/**
 * 모바일 카드: 번호·첫 미팅 일시·상태 / 제목 / 고객·다음 미팅·관심 상권·희망 업종·예산·연락처.
 * 날짜가 둘이라 무슨 날짜인지 글로 붙인다.
 */
function getMobileCard(c: MeetingSummary): ListMobileCard {
  return {
    badges: <GoodplaceStatusBadge label={MEETING_STATUS_LABELS[c.status]} status={c.status} />,
    details: [
      c.customer.name,
      c.nextMeetAt ? `다음 미팅 ${formatSeoulDateTime(c.nextMeetAt)}` : null,
      c.interestArea,
      c.desiredBusiness,
      c.budget === null ? null : `예산 ${formatManwon(c.budget)}`,
      formatPhone(c.customer.phone),
    ],
    meta: `첫 미팅 ${formatSeoulDateTime(c.meetAt)}`,
    title: c.title,
  };
}

export function GoodplaceMeetingTable() {
  return (
    <ListTable
      addLink={{ href: '/goodplace/meetings/new', label: '새 미팅' }}
      columns={COLUMNS}
      emptyText="아직 미팅이 없습니다."
      load={listMeetings}
      minWidth="74rem"
      mobileCard={getMobileCard}
      rowLink={(c) => ({
        extra: <CopyCodeButton code={c.code} label="케이스 번호" />,
        href: `/goodplace/meetings/${c.code}`,
        label: `미팅 ${c.title} 상세 보기`,
        text: c.code,
      })}
      defaultSort={{ field: 'meetAt', order: 'desc' }}
      searchFields={[
        { label: '케이스 번호', value: 'code' },
        { label: '제목', value: 'title' },
        { label: '고객', value: 'customer' },
        { label: '연락처', value: 'phone' },
        { label: '관심 상권', value: 'interestArea' },
        { label: '희망 업종', value: 'desiredBusiness' },
      ]}
      statusOptions={STATUS_OPTIONS}
      title="미팅"
      unit="건"
    />
  );
}

export function GoodplaceNewMeeting() {
  const searchParams = useSearchParams();
  return (
    <GoodplaceMeetingForm
      initialCustomerCode={searchParams.get('customer')}
      // 일정 날짜 모달의 [새 미팅]에서 오면 ?date=. 틀리면 없는 것처럼 둔다.
      initialDate={readScheduleDate(searchParams.get('date'))}
    />
  );
}

export function GoodplaceMeetingEdit({ code }: { code: string }) {
  return (
    <DataLoader load={getMeeting} loadKey={code} noun="미팅">
      {(meeting) => <GoodplaceMeetingForm meeting={meeting} />}
    </DataLoader>
  );
}
