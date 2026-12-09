'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GroupHead } from '@/components/page-parts';
import { Pagination } from '@/components/pagination';
import { StatusBadge } from '@/components/status-badge';
import { formatSeoulDateTime } from '@/lib/choidolsang-inquiries-api';
import {
  listSalesItems,
  type SalesItemsResponse,
  type SalesPeriod,
} from '@/lib/choidolsang-sales-api';
import { formatCount } from '@/lib/goodplace-format';
import { formatWon } from '@/lib/money';
import { SMALL_BUTTON_CLASS_NAME } from '@/lib/ui';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; key: string; data: SalesItemsResponse };

type SalesItemsTableProps = {
  period: SalesPeriod;
  page: number;
  /** 한 페이지 개수 (주소의 size) */
  size: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
};

const TH_CLASS_NAME = 'h-12 px-5 text-[13px] font-semibold whitespace-nowrap';

// 이 기간 매출로 잡힌 예약: 업무 완료 수입과 취소 수익(매출로 잡힌 시각 최근 순). 행을 누르면 예약 상세로 간다.
export function SalesItemsTable({
  period,
  page,
  size,
  onPageChange,
  onPageSizeChange,
}: SalesItemsTableProps) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const loadKey = `${period.kind}:${period.key}:${page}:${size}`;

  useEffect(() => {
    let isActive = true;
    setState({ kind: 'loading' });
    const [kind, key, pageText, sizeText] = loadKey.split(':') as [
      SalesPeriod['kind'],
      string,
      string,
      string,
    ];

    // reloadKey는 '다시 시도'로 같은 조건을 다시 불러오기 위한 값이다.
    void reloadKey;
    listSalesItems({ key, kind }, Number(pageText), Number(sizeText))
      .then((data) => {
        if (isActive) {
          setState({ data, key: loadKey, kind: 'loaded' });
        }
      })
      .catch(() => {
        if (isActive) {
          setState({ kind: 'error' });
        }
      });

    return () => {
      isActive = false;
    };
  }, [loadKey, reloadKey]);

  const data = state.kind === 'loaded' && state.key === loadKey ? state.data : null;

  return (
    <section aria-label="매출 내역">
      <GroupHead
        count={data ? `${formatCount(data.pagination.total)}건` : null}
        title="매출 내역"
      />
      {/* 표는 카드 안에서만 가로로 밀린다. */}
      <div className="overflow-x-auto rounded-[18px] bg-[var(--surface)]">
        <table className="w-full min-w-[52rem] table-fixed text-left text-sm">
          <thead className="border-b border-[var(--line)]/60 text-[var(--muted)]">
            <tr>
              <th className={`w-32 ${TH_CLASS_NAME}`} scope="col">
                예약 번호
              </th>
              <th className={`w-28 ${TH_CLASS_NAME}`} scope="col">
                상태
              </th>
              <th className={`w-44 ${TH_CLASS_NAME}`} scope="col">
                매출 일시
              </th>
              <th className={`w-32 ${TH_CLASS_NAME}`} scope="col">
                예약자
              </th>
              <th className={TH_CLASS_NAME} scope="col">
                돌상 컨셉
              </th>
              <th className={`w-36 text-right ${TH_CLASS_NAME}`} scope="col">
                매출 금액
              </th>
            </tr>
          </thead>
          <tbody>
            {data
              ? data.items.map((item) => (
                  <tr
                    className="relative cursor-pointer border-b border-[var(--line)]/40 last:border-b-0 hover:bg-[var(--background)]/60 has-[a:focus-visible]:bg-[var(--brand-soft)]"
                    key={`${item.status}-${item.code}`}
                  >
                    <td className="px-5 py-3.5">
                      <Link
                        aria-label={`예약 ${item.code} 상세 보기`}
                        className="font-mono text-[13px] tracking-wide whitespace-nowrap text-[var(--muted)] outline-none after:absolute after:inset-0"
                        href={`/choidolsang/reservations/${item.code}`}
                        translate="no"
                      >
                        {item.code}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">
                      {item.status === 'completed' ? (
                        <StatusBadge label="완료" tone="done" />
                      ) : (
                        <StatusBadge label="취소" tone="muted" />
                      )}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap tabular-nums">
                      {formatSeoulDateTime(item.recordedAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="truncate font-semibold" title={item.customerName}>
                        {item.customerName}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="truncate" title={item.conceptName}>
                        {item.conceptName}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold whitespace-nowrap tabular-nums">
                      {formatWon(item.amount)}
                    </td>
                  </tr>
                ))
              : null}
          </tbody>
        </table>
        {state.kind === 'error' ? (
          <div className="flex flex-col items-center gap-3 px-6 py-10" role="alert">
            <p className="text-sm text-[var(--error)]">매출 내역을 불러오지 못했습니다.</p>
            <button
              className={SMALL_BUTTON_CLASS_NAME}
              onClick={() => setReloadKey((key) => key + 1)}
              type="button"
            >
              다시 시도
            </button>
          </div>
        ) : data === null ? (
          <p className="px-6 py-10 text-center text-sm text-[var(--muted)]">불러오고 있습니다.</p>
        ) : data.items.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-[var(--muted)]">
            이 기간 매출이 없습니다.
          </p>
        ) : null}
      </div>
      {data ? (
        <div className="mt-4">
          <Pagination
            label="매출 내역 페이지"
            onChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            page={data.pagination.page}
            pageSize={size}
            total={data.pagination.total}
            totalPages={data.pagination.totalPages}
          />
        </div>
      ) : null}
    </section>
  );
}
