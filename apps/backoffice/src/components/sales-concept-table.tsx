import { GroupHead } from '@/components/page-parts';
import type { SalesSummary } from '@/lib/choidolsang-sales-api';
import { formatCount } from '@/lib/goodplace-format';
import { formatWon } from '@/lib/money';
import { FAINT_CLASS_NAME, TAG_CLASS_NAME } from '@/lib/ui';

const TH_CLASS_NAME = 'h-12 px-5 text-[13px] font-semibold whitespace-nowrap';

// 돌상 컨셉별 매출. 업무 완료 수입만 세며(취소 수익 제외), 비중은 얇은 막대로 함께 보여 준다.
export function SalesConceptTable({ rows }: { rows: SalesSummary['byConcept'] }) {
  return (
    <section aria-label="돌상 컨셉별 매출">
      <GroupHead count={`${formatCount(rows.length)}개`} title="돌상 컨셉별 매출">
        <span className={`text-xs ${FAINT_CLASS_NAME}`}>업무 완료 기준, 취소 수익 제외</span>
      </GroupHead>
      {/* 표는 카드 안에서만 가로로 밀린다. */}
      <div className="overflow-x-auto rounded-[18px] bg-[var(--surface)]">
        <table className="w-full min-w-[32rem] table-fixed text-left text-sm">
          <thead className="border-b border-[var(--line)]/60 text-[var(--muted)]">
            <tr>
              <th className={TH_CLASS_NAME} scope="col">
                돌상 컨셉
              </th>
              <th className={`w-24 text-right ${TH_CLASS_NAME}`} scope="col">
                건수
              </th>
              <th className={`w-36 text-right ${TH_CLASS_NAME}`} scope="col">
                매출
              </th>
              <th className={`w-44 ${TH_CLASS_NAME}`} scope="col">
                비중
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                className="border-b border-[var(--line)]/40 last:border-b-0 hover:bg-[var(--background)]/60"
                key={row.conceptId}
              >
                <td className="px-5 py-3.5">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-semibold" title={row.name}>
                      {row.name}
                    </span>
                    {row.isDeleted ? <span className={TAG_CLASS_NAME}>삭제됨</span> : null}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-right whitespace-nowrap tabular-nums">
                  {formatCount(row.count)}건
                </td>
                <td className="px-5 py-3.5 text-right font-bold whitespace-nowrap tabular-nums">
                  {formatWon(row.totalAmount)}
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--background)]">
                      <span
                        className="block h-full rounded-full bg-[var(--brand)]"
                        style={{ width: `${Math.min(row.share, 100)}%` }}
                      />
                    </span>
                    <span className={`w-11 text-right text-xs tabular-nums ${FAINT_CLASS_NAME}`}>
                      {row.share}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-[var(--muted)]">
            이 기간 매출이 없습니다.
          </p>
        ) : null}
      </div>
    </section>
  );
}
