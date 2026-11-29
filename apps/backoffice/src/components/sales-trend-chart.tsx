import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { SalesSummary } from '@/lib/choidolsang-sales-api';
import { formatCount } from '@/lib/goodplace-format';
import { formatWon } from '@/lib/money';
import { FAINT_CLASS_NAME, FOCUS_CLASS_NAME } from '@/lib/ui';

type SalesTrendChartProps = {
  /** 막대 위 제목 (예: '최근 12개월', '2026년 흐름') */
  title: string;
  trend: SalesSummary['trend'];
  /** 강조할 달(월 보기에서 보고 있는 달). 연 보기는 null */
  selectedMonth: string | null;
  /** 막대를 누르면 가는 그 달 매출 주소 */
  monthHref: (month: string) => string;
};

/** 막대 높이: 가장 큰 달을 80%로 둔다(위쪽은 툴팁 자리). */
const BAR_MAX_PERCENT = 80;

function formatMonthLong(month: string): string {
  const [year, value] = month.split('-').map(Number);
  return `${year}년 ${value}월`;
}

// 12개 달 매출 막대 (수입 화면 막대와 같은 모양). 한 가지 값이라 범례 없이 제목이 무엇을 그렸는지 말한다.
// 막대를 누르면 그 달 매출로 가고, 마우스를 올리거나 포커스하면 금액·건수를 보여 준다.
export function SalesTrendChart({ title, trend, selectedMonth, monthHref }: SalesTrendChartProps) {
  const max = Math.max(...trend.map((point) => point.totalAmount), 0);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-bold">{title}</h3>
        <span className={`text-xs ${FAINT_CLASS_NAME}`}>막대를 누르면 그 달로 갑니다</span>
      </div>
      <ul
        aria-label={`${title} 월별 매출`}
        className="relative mt-3.5 grid h-[132px] grid-cols-12 items-end gap-1.5 sm:gap-2.5"
      >
        {trend.map((point, index) => {
          const height = max > 0 ? (point.totalAmount / max) * BAR_MAX_PERCENT : 0;
          const isSelected = point.month === selectedMonth;
          const isHighlighted = isSelected || selectedMonth === null;
          const monthNumber = Number(point.month.slice(5, 7));
          const title = `${formatMonthLong(point.month)} ${
            point.totalAmount > 0 ? formatWon(point.totalAmount) : '없음'
          }`;
          // 왼쪽 여섯 칸은 툴팁을 오른쪽으로, 나머지는 왼쪽으로 펼쳐 카드 밖으로 나가지 않게 한다.
          const tipStyle: CSSProperties = {
            bottom: `calc(${height}% + 30px)`,
            ...(index < 6 ? { left: '-8px' } : { right: '-8px' }),
          };

          return (
            <li className="group/bar relative h-full" key={point.month}>
              <Link
                aria-current={isSelected ? 'date' : undefined}
                aria-label={`${title}, ${formatCount(point.count)}건. 이 달 보기`}
                className={`flex h-full cursor-pointer flex-col items-center justify-end gap-1.5 rounded-md ${FOCUS_CLASS_NAME}`}
                href={monthHref(point.month)}
                scroll={false}
              >
                <span
                  aria-hidden="true"
                  className={`block w-3.5 rounded-[7px] ${
                    isHighlighted ? 'bg-[var(--brand)]' : 'bg-[var(--brand)]/20'
                  } group-hover/bar:bg-[var(--brand-hover)]`}
                  style={{ height: `${height}%` }}
                />
                <span
                  aria-hidden="true"
                  className={`text-[11px] tabular-nums ${
                    isSelected
                      ? 'font-extrabold text-[var(--brand)]'
                      : `font-semibold ${FAINT_CLASS_NAME}`
                  }`}
                >
                  {monthNumber}
                </span>
              </Link>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute z-10 hidden rounded-[10px] bg-[var(--foreground)] px-2.5 py-[7px] text-xs whitespace-nowrap text-[var(--surface)] tabular-nums group-hover/bar:block group-has-[a:focus-visible]/bar:block"
                style={tipStyle}
              >
                <b className="block text-[13px]">{title}</b>
                {formatCount(point.count)}건
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
