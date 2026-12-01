'use client';

import { useId, useState } from 'react';
import { Icon } from '@/components/icon';
import type { AgentQuery, AgentQueryCell } from '@/lib/agent-types';
import { FAINT_CLASS_NAME, FOCUS_CLASS_NAME } from '@/lib/ui';

// 조회 결과 (docs/design/agent-chat.md 3절 query). 기본 접힘, 펼치면 표 20줄까지.
// 대화 상세에서 다시 읽은 조회는 rows가 없어(계약) 이름과 건수만 보인다.

const VISIBLE_ROWS = 20;

const HEAD_BASE_CLASS_NAME =
  'flex h-11 w-full items-center gap-2 rounded-[14px] pr-2.5 pl-3.5 text-left text-[13px] font-semibold text-[var(--muted)]';

function formatCell(value: AgentQueryCell): string {
  if (value === null) {
    return '-';
  }

  if (typeof value === 'boolean') {
    return value ? '예' : '아니오';
  }

  return typeof value === 'number' ? value.toLocaleString('ko-KR') : value;
}

function countText(query: AgentQuery): string {
  const count = query.rowCount ?? query.rows?.length ?? null;

  if (count === null) {
    return '';
  }

  return ` · ${count.toLocaleString('ko-KR')}${query.hasMore ? '건 이상' : '건'}`;
}

export function AgentQueryResult({ query }: { query: AgentQuery }) {
  const [isOpen, setIsOpen] = useState(false);
  const bodyId = useId();
  const rows = query.rows ?? [];
  const title = query.purpose || '조회';
  const canOpen = rows.length > 0;
  const total = query.rowCount ?? rows.length;
  const hidden = Math.max(0, total - Math.min(rows.length, VISIBLE_ROWS));

  const label = (
    <>
      <Icon className="size-4 shrink-0" name="table" />
      <span className="min-w-0 truncate">
        <span className="font-bold text-[var(--foreground)]">{title}</span>
        <span className="tabular-nums">{countText(query)}</span>
      </span>
    </>
  );

  if (!canOpen) {
    return (
      <div className="rounded-[14px] bg-[var(--background)]">
        <p className={`${HEAD_BASE_CLASS_NAME} cursor-default`}>{label}</p>
      </div>
    );
  }

  return (
    <div className="rounded-[14px] bg-[var(--background)]">
      <button
        aria-controls={bodyId}
        aria-expanded={isOpen}
        className={`${HEAD_BASE_CLASS_NAME} cursor-pointer transition hover:bg-[var(--line)]/60 hover:text-[var(--foreground)] ${FOCUS_CLASS_NAME}`}
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        {label}
        <Icon
          className={`ml-auto size-4 shrink-0 transition ${isOpen ? 'rotate-180' : ''}`}
          name="chevron-down"
        />
      </button>
      {isOpen ? (
        <div className="px-3.5 pb-3" id={bodyId}>
          <div className="overflow-x-auto rounded-[10px] bg-[var(--surface)]">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">
                {title} 결과 {total.toLocaleString('ko-KR')}건
              </caption>
              <thead>
                <tr>
                  {query.columns.map((column, index) => (
                    <th
                      className="h-[34px] border-b border-[var(--line)]/60 px-3 text-xs font-semibold whitespace-nowrap text-[var(--muted)]"
                      // biome-ignore lint/suspicious/noArrayIndexKey: 열 이름이 겹칠 수 있고 순서는 고정이다.
                      key={index}
                      scope="col"
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, VISIBLE_ROWS).map((row, rowIndex) => (
                  <tr
                    className="border-b border-[var(--line)]/40 last:border-b-0"
                    // biome-ignore lint/suspicious/noArrayIndexKey: 조회 결과 줄은 id가 없고 순서가 고정이다.
                    key={rowIndex}
                  >
                    {row.map((cell, cellIndex) => (
                      <td
                        className={`px-3 py-2 text-[13px] whitespace-nowrap ${
                          typeof cell === 'number' ? 'text-right tabular-nums' : ''
                        }`}
                        // biome-ignore lint/suspicious/noArrayIndexKey: 칸 순서는 열 순서와 같다.
                        key={cellIndex}
                      >
                        {formatCell(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hidden > 0 || query.truncated ? (
            <p className={`mt-2 text-xs ${FAINT_CLASS_NAME}`}>
              {hidden > 0 ? `외 ${hidden.toLocaleString('ko-KR')}건` : ''}
              {query.truncated ? ' (일부만 받음)' : ''}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
