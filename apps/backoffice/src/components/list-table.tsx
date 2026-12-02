'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';
import { Icon } from '@/components/icon';
import { Chip, Notice, PageHead } from '@/components/page-parts';
import { Pagination } from '@/components/pagination';
import { type ListQuery, type Paginated, parsePageSize, toListParams } from '@/lib/list-query';
import {
  CARD_CLASS_NAME,
  FOCUS_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';

type SortOrder = 'asc' | 'desc';

export type ListColumn<T> = {
  key: string;
  label: string;
  className?: string;
  align?: 'right';
  /** 이 열로 정렬할 때 API에 보내는 값. 없으면 정렬하지 않는다. */
  sortField?: string;
  /** 처음 눌렀을 때 정렬 방향. 날짜·금액은 desc, 글자는 asc(기본) */
  firstOrder?: SortOrder;
  render: (item: T) => ReactNode;
};

export type ListOption = { value: string; label: string };

/** 상태 칩 왼쪽에 두는 고르기 필터 (예: 담당자). 고르지 않으면 allLabel */
export type ListSelectFilter = {
  /** 주소·API 쿼리 이름 */
  param: string;
  /** 보조기기 이름 (예: "담당자") */
  label: string;
  /** 고르지 않았을 때 보이는 말 (예: "담당자 전체") */
  allLabel: string;
  options: ListOption[];
};

/** 첫 열 링크. 행 전체가 이 링크로 이동한다. */
export type RowLink = {
  href: string;
  label: string;
  text: string;
  extra?: ReactNode;
  /** 번호가 아니라 이름이면 true (고정폭·회색 대신 굵은 글자) */
  isName?: boolean;
};

/**
 * 모바일(md 미만) 카드 한 장의 내용. 링크 주소·번호·aria-label은 rowLink를 그대로 쓴다.
 * 1줄: 번호(rowLink.text, 고정폭)·meta와 오른쪽 badges, 2줄: title, 3줄: details를 ' · '로 잇는다.
 */
export type ListMobileCard = {
  /** 1줄 번호 옆 옅은 글자 (날짜 등) */
  meta?: ReactNode;
  /** 1줄 오른쪽 배지 */
  badges?: ReactNode;
  /** 2줄 핵심 이름 */
  title: ReactNode;
  /** 3줄 보조 정보. 빈 값(null·'')은 뺀다 */
  details?: ReactNode[];
  /** 처리가 필요한 카드: 옅은 warning 바탕 (표의 rowClassName 강조와 같은 뜻) */
  isHighlighted?: boolean;
};

/** 주소에서 읽어 API에 그대로 넘기는 필터. 고르기 UI 없이 안내 줄 등에서 켜고 끈다(예: needs=completion). */
export type ListHiddenFilter = { param: string; values: string[] };

/** 표 위 안내 줄에 넘기는 값 */
export type ListSummaryContext<D> = {
  data: D;
  filters: Record<string, string>;
  /** 필터 하나를 켜거나(value) 끈다(null). 1페이지로 돌아간다 */
  setFilter: (param: string, value: string | null) => void;
};

type ListTableProps<T extends { id: string }, D extends Paginated<T> = Paginated<T>> = {
  title: string;
  unit: string;
  /** 검색 항목. '전체 항목'은 자동으로 맨 앞에 붙는다. */
  searchFields: ListOption[];
  /** 상태 필터. 없으면 필터를 보이지 않는다. */
  statusOptions?: ListOption[];
  /** 상태 칩 왼쪽의 고르기 필터 */
  selectFilters?: ListSelectFilter[];
  /** 고르기 UI 없이 주소로만 거는 필터 */
  hiddenFilters?: ListHiddenFilter[];
  columns: ListColumn<T>[];
  /** 정렬을 고르지 않았을 때 API가 쓰는 기본 정렬. 머리글 표시에만 쓴다. */
  defaultSort: { field: string; order: SortOrder };
  /**
   * 첫 열(번호) 링크. 행 전체가 이 링크로 이동한다.
   * listQuery는 지금 목록 조건('?q=...' 또는 '')으로, 상세에서 목록으로 돌아올 때 쓸 수 있다.
   */
  rowLink: (item: T, listQuery: string) => RowLink;
  load: (query: ListQuery) => Promise<D>;
  emptyText: string;
  minWidth: string;
  addLink?: { href: string; label: string };
  /** 행에 더 줄 클래스 (예: 처리가 필요한 행 강조) */
  rowClassName?: (item: T) => string;
  /** 필터 바와 표 사이 안내 줄. 불러온 뒤에만 그린다 */
  summary?: (context: ListSummaryContext<D>) => ReactNode;
  /** 있으면 모바일(md 미만)에서 표 대신 행마다 카드로 보인다 */
  mobileCard?: (item: T) => ListMobileCard;
};

export type ListLoadState<T, D extends Paginated<T> = Paginated<T>> =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; data: D };

const SORT_ICONS = { asc: 'arrow-up', desc: 'arrow-down' } as const;
const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

function ListRow<T>({
  columns,
  item,
  link,
  className = '',
}: {
  columns: ListColumn<T>[];
  item: T;
  link: RowLink;
  className?: string;
}) {
  return (
    <tr
      className={`relative cursor-pointer border-b border-[var(--line)]/40 last:border-b-0 hover:bg-[var(--background)]/60 has-[a:focus-visible]:bg-[var(--brand-soft)] ${className}`}
    >
      {columns.map((column, index) => (
        <td
          className={`px-5 py-3.5 ${column.align === 'right' ? 'text-right whitespace-nowrap tabular-nums' : ''}`}
          key={column.key}
        >
          {index === 0 ? (
            <span className="flex min-w-0 items-center gap-1">
              <Link
                aria-label={link.label}
                className={`outline-none after:absolute after:inset-0 ${
                  link.isName
                    ? 'block min-w-0 truncate font-semibold'
                    : 'font-mono text-[13px] tracking-wide whitespace-nowrap text-[var(--muted)]'
                }`}
                href={link.href}
                title={link.isName ? link.text : undefined}
                translate={link.isName ? undefined : 'no'}
              >
                {link.text}
              </Link>
              {link.extra}
            </span>
          ) : (
            column.render(item)
          )}
        </td>
      ))}
    </tr>
  );
}

// 처리 필요 카드 바탕. 표(흰 카드 위 warning-soft 50%)와 같아 보이도록 흰 바탕과 섞는다.
const MOBILE_CARD_HIGHLIGHT_CLASS_NAME =
  'bg-[color-mix(in_srgb,var(--warning-soft)_50%,var(--surface))]';

/** 모바일 카드 한 장. 카드 전체가 상세 링크이고, 안에 다른 버튼을 두지 않는다. */
function MobileCardItem({ card, link }: { card: ListMobileCard; link: RowLink }) {
  const detailsId = useId();
  const details = (card.details ?? []).filter(
    (detail) => detail !== null && detail !== undefined && detail !== '',
  );
  const hasFirstLine = !link.isName || card.meta || card.badges;

  return (
    <li>
      <Link
        aria-describedby={detailsId}
        aria-label={link.label}
        className={`block cursor-pointer rounded-[18px] px-4 py-3.5 transition hover:shadow-(--shadow-lift) [&_*]:cursor-pointer ${
          card.isHighlighted ? MOBILE_CARD_HIGHLIGHT_CLASS_NAME : 'bg-[var(--surface)]'
        } ${FOCUS_CLASS_NAME}`}
        href={link.href}
      >
        <span className="block" id={detailsId}>
          {hasFirstLine ? (
            <span className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]/70">
              <span className="flex min-w-0 items-center gap-2">
                {link.isName ? null : (
                  <span className="font-mono tracking-wide whitespace-nowrap" translate="no">
                    {link.text}
                  </span>
                )}
                {card.meta ? (
                  <span className="truncate whitespace-nowrap tabular-nums">{card.meta}</span>
                ) : null}
              </span>
              {card.badges ? (
                <span className="flex shrink-0 items-center gap-1.5">{card.badges}</span>
              ) : null}
            </span>
          ) : null}
          <span
            className={`block truncate text-[15px] font-bold text-[var(--foreground)] ${hasFirstLine ? 'mt-1' : ''}`}
          >
            {card.title}
          </span>
          {details.length > 0 ? (
            <span className="mt-0.5 block truncate text-[13px] text-[var(--muted)]">
              {details.map((detail, index) => (
                // 보조 정보는 순서가 고정된 짧은 값이라 순서를 key로 쓴다.
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed-order detail items.
                <span key={index}>
                  {index > 0 ? ' · ' : null}
                  {detail}
                </span>
              ))}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

/** 모바일 카드 목록. 불러오는 중·없음·오류는 흰 카드 안 문구로 보인다. */
function MobileCardList<T extends { id: string }>({
  state,
  mobileCard,
  rowLink,
  listQuery,
  title,
  message,
}: {
  state: ListLoadState<T>;
  mobileCard: (item: T) => ListMobileCard;
  rowLink: (item: T, listQuery: string) => RowLink;
  listQuery: string;
  title: string;
  message: ReactNode;
}) {
  if (state.kind !== 'loaded' || state.data.items.length === 0) {
    return <div className={`${CARD_CLASS_NAME} md:hidden`}>{message}</div>;
  }

  return (
    <ul aria-label={title} className="flex flex-col gap-2 md:hidden">
      {state.data.items.map((item) => (
        <MobileCardItem card={mobileCard(item)} key={item.id} link={rowLink(item, listQuery)} />
      ))}
    </ul>
  );
}

function ColumnHeader<T>({
  column,
  order,
  onSort,
}: {
  column: ListColumn<T>;
  order: SortOrder | null;
  onSort: (column: ListColumn<T>) => void;
}) {
  const isRight = column.align === 'right';

  return (
    <th
      aria-sort={order ? ARIA_SORT[order] : undefined}
      className={`h-12 px-5 text-[13px] font-semibold whitespace-nowrap ${isRight ? 'text-right' : ''} ${column.className ?? ''}`}
      scope="col"
    >
      {column.sortField ? (
        <button
          className={`inline-flex cursor-pointer items-center gap-1 rounded-md font-semibold hover:text-[var(--foreground)] ${isRight ? 'flex-row-reverse' : ''} ${order ? 'text-[var(--foreground)]' : ''} ${FOCUS_CLASS_NAME}`}
          onClick={() => onSort(column)}
          type="button"
        >
          {column.label}
          <Icon
            className={`size-3.5 ${order ? 'text-[var(--brand)]' : 'opacity-40'}`}
            name={order ? SORT_ICONS[order] : 'chevrons-up-down'}
          />
        </button>
      ) : (
        column.label
      )}
    </th>
  );
}

/** 표 카드 안의 불러오는 중·없음·오류 */
function TableMessage<T>({
  state,
  hasFilter,
  title,
  emptyText,
  onRetry,
}: {
  state: ListLoadState<T>;
  hasFilter: boolean;
  title: string;
  emptyText: string;
  onRetry: () => void;
}) {
  if (state.kind === 'loading') {
    return <Notice text="불러오고 있습니다." />;
  }

  if (state.kind === 'error') {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-10" role="alert">
        <p className="text-sm text-[var(--error)]">{title}을(를) 불러오지 못했습니다.</p>
        <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
          다시 시도
        </button>
      </div>
    );
  }

  return state.data.items.length === 0 ? (
    <Notice text={hasFilter ? '검색 결과가 없습니다.' : emptyText} />
  ) : null;
}

type ListFilterBarProps = {
  title: string;
  searchFields: ListOption[];
  statusOptions?: ListOption[];
  searchField: string;
  searchText: string;
  status: string | null;
  hasFilter: boolean;
  onSearchFieldChange: (value: string) => void;
  onSearchTextChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** 상태 칩을 눌렀을 때. statusOptions가 있을 때만 쓴다. */
  onStatusChange?: (status: string | null) => void;
  /** 상태 칩 왼쪽의 고르기 필터와 지금 값 */
  selectFilters?: ListSelectFilter[];
  filterValues?: Record<string, string>;
  onFilterChange?: (param: string, value: string | null) => void;
  onReset: () => void;
};

// 회색 바탕 위 고르기 필터. 모양은 눌리지 않은 칩(page)과 같고, 값을 고르면 글자가 진해진다.
function SelectFilter({
  filter,
  value,
  onChange,
}: {
  filter: ListSelectFilter;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className="relative shrink-0">
      <select
        aria-label={filter.label}
        className={`h-9 cursor-pointer appearance-none rounded-full bg-[var(--surface)] pr-8 pl-3.5 text-sm font-semibold transition hover:text-[var(--foreground)] hover:shadow-[inset_0_0_0_1px_var(--line)] ${
          value ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
        } ${FOCUS_CLASS_NAME}`}
        onChange={(event) => onChange(event.target.value || null)}
        value={value ?? ''}
      >
        <option value="">{filter.allLabel}</option>
        {filter.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Icon
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-[var(--muted)]"
        name="chevron-down"
      />
    </div>
  );
}

/** 왼쪽 검색 묶음, 오른쪽 상태 칩. 모바일은 두 줄. searchFields 앞에 '전체 항목'이 붙는다. */
export function ListFilterBar({
  title,
  searchFields,
  statusOptions,
  searchField,
  searchText,
  status,
  hasFilter,
  onSearchFieldChange,
  onSearchTextChange,
  onSubmit,
  onStatusChange,
  selectFilters = [],
  filterValues = {},
  onFilterChange,
  onReset,
}: ListFilterBarProps) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
        <form
          aria-label={`${title} 검색`}
          className="flex h-11 min-w-0 flex-1 items-center gap-1 rounded-[14px] bg-[var(--surface)] p-1 focus-within:outline-2 focus-within:outline-[var(--brand)] sm:max-w-[30rem]"
          onSubmit={onSubmit}
        >
          <div className="relative shrink-0">
            <select
              aria-label="검색 항목"
              className="h-9 cursor-pointer appearance-none rounded-[10px] bg-[var(--background)] pr-8 pl-3 text-sm font-semibold outline-none"
              onChange={(event) => onSearchFieldChange(event.target.value)}
              value={searchField}
            >
              {[{ label: '전체 항목', value: 'all' }, ...searchFields].map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <Icon
              className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-[var(--muted)]"
              name="chevron-down"
            />
          </div>
          <Icon
            className="ml-2 hidden size-4 shrink-0 text-[var(--muted)]/70 sm:block"
            name="search"
          />
          <input
            aria-label="검색어"
            className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none placeholder:text-[var(--muted)]/70"
            maxLength={100}
            onChange={(event) => onSearchTextChange(event.target.value)}
            placeholder="검색어 입력"
            type="search"
            value={searchText}
          />
          <button
            className="h-9 shrink-0 cursor-pointer rounded-[10px] bg-[var(--foreground)] px-4 text-sm font-semibold text-[var(--surface)] outline-none transition hover:bg-[var(--foreground)]/85 active:translate-y-px"
            type="submit"
          >
            검색
          </button>
        </form>
        {hasFilter ? (
          <button className={`${TEXT_BUTTON_CLASS_NAME} text-sm`} onClick={onReset} type="button">
            검색 초기화
          </button>
        ) : null}
      </div>
      {/* 상태 열이 표 오른쪽 끝에 있으므로 상태 필터도 오른쪽 끝에 둔다. 고르기 필터는 그 왼쪽 */}
      {selectFilters.length > 0 || statusOptions ? (
        <div className="flex flex-wrap items-center gap-2">
          {selectFilters.map((filter) => (
            <SelectFilter
              filter={filter}
              key={filter.param}
              onChange={(value) => onFilterChange?.(filter.param, value)}
              value={filterValues[filter.param] ?? null}
            />
          ))}
          {selectFilters.length > 0 && statusOptions ? (
            <span aria-hidden="true" className="mx-1 h-5 w-px bg-[var(--line)]" />
          ) : null}
          {statusOptions ? (
            <StatusChips onStatusChange={onStatusChange} options={statusOptions} status={status} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function StatusChips({
  options,
  status,
  onStatusChange,
}: {
  options: ListOption[];
  status: string | null;
  onStatusChange?: (status: string | null) => void;
}) {
  return (
    <fieldset aria-label="상태" className="m-0 flex flex-wrap gap-2 border-0 p-0">
      <Chip onClick={() => onStatusChange?.(null)} pressed={status === null}>
        전체
      </Chip>
      {options.map((option) => (
        <Chip
          key={option.value}
          onClick={() => onStatusChange?.(option.value)}
          pressed={status === option.value}
        >
          {option.label}
        </Chip>
      ))}
    </fieldset>
  );
}

type ListViewProps<T extends { id: string }> = Pick<
  ListTableProps<T>,
  | 'title'
  | 'unit'
  | 'columns'
  | 'rowLink'
  | 'emptyText'
  | 'minWidth'
  | 'addLink'
  | 'rowClassName'
  | 'mobileCard'
> & {
  /** 필터 바와 표 사이 안내 줄 */
  summary?: ReactNode;
  state: ListLoadState<T>;
  /** 정렬 중인 열의 sortField. 없으면 null */
  activeSort: string | null;
  activeOrder: SortOrder;
  hasFilter: boolean;
  listQuery: string;
  filterBar: ReactNode;
  onSort: (column: ListColumn<T>) => void;
  onRetry: () => void;
  onPage: (page: number) => void;
  /** 지금 한 페이지 개수(주소 값) */
  pageSize: number;
  /** 개수를 바꿨을 때. 1페이지로 돌아간다 */
  onPageSize: (size: number) => void;
  /** 열 폭을 머리글 className으로 고정한다 (긴 글은 칸 안에서 말줄임) */
  fixedLayout?: boolean;
};

/** 목록: 제목 줄 → 필터 바 → 표 카드 → 페이지 (docs/design/goodplace-style-guide.md '표'·'필터 바') */
export function ListView<T extends { id: string }>({
  title,
  unit,
  columns,
  rowLink,
  emptyText,
  minWidth,
  addLink,
  rowClassName,
  summary,
  state,
  activeSort,
  activeOrder,
  hasFilter,
  listQuery,
  filterBar,
  onSort,
  onRetry,
  onPage,
  pageSize,
  onPageSize,
  fixedLayout = false,
  mobileCard,
}: ListViewProps<T>) {
  const pagination = state.kind === 'loaded' ? state.data.pagination : null;
  const message = (
    <TableMessage
      emptyText={emptyText}
      hasFilter={hasFilter}
      onRetry={onRetry}
      state={state}
      title={title}
    />
  );

  return (
    <section>
      <PageHead
        controlsClassName="flex items-center gap-2"
        count={pagination ? `${pagination.total.toLocaleString()}${unit}` : null}
        title={title}
      >
        {addLink ? (
          <Link className={PRIMARY_BUTTON_CLASS_NAME} href={addLink.href}>
            <Icon className="size-4" name="plus" />
            {addLink.label}
          </Link>
        ) : null}
      </PageHead>

      {filterBar}

      {summary}

      {/* 모바일은 행마다 카드로 보여 옆으로 밀리지 않는다. 카드가 없는 목록은 표 그대로 둔다. */}
      {mobileCard ? (
        <MobileCardList
          listQuery={listQuery}
          message={message}
          mobileCard={mobileCard}
          rowLink={rowLink}
          state={state}
          title={title}
        />
      ) : null}

      {/* 표는 카드 안에서만 가로로 밀린다. */}
      <div
        className={`overflow-x-auto rounded-[18px] bg-[var(--surface)] ${mobileCard ? 'hidden md:block' : ''}`}
      >
        <table
          className={`w-full text-left text-sm ${fixedLayout ? 'table-fixed' : ''}`}
          style={{ minWidth }}
        >
          <thead className="border-b border-[var(--line)]/60 text-[var(--muted)]">
            <tr>
              {columns.map((column) => (
                <ColumnHeader
                  column={column}
                  key={column.key}
                  onSort={onSort}
                  order={
                    column.sortField !== undefined && column.sortField === activeSort
                      ? activeOrder
                      : null
                  }
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {state.kind === 'loaded'
              ? state.data.items.map((item) => (
                  <ListRow
                    className={rowClassName?.(item)}
                    columns={columns}
                    item={item}
                    key={item.id}
                    link={rowLink(item, listQuery)}
                  />
                ))
              : null}
          </tbody>
        </table>
        {message}
      </div>

      {pagination ? (
        <div className="mt-4">
          <Pagination
            label={`${title} 페이지`}
            onChange={onPage}
            onPageSizeChange={onPageSize}
            page={pagination.page}
            pageSize={pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
          />
        </div>
      ) : null}
    </section>
  );
}

function parsePageNumber(value: string | null): number {
  const page = Number.parseInt(value ?? '', 10);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function pickAllowed(value: string | null, allowed: string[]): string | null {
  return value !== null && allowed.includes(value) ? value : null;
}

/** 주소의 쿼리를 읽는다. 허용하지 않는 값은 기본값으로 둔다. */
function parseListQuery<T>(
  params: URLSearchParams,
  {
    searchFields,
    statusOptions,
    selectFilters = [],
    hiddenFilters = [],
    columns,
  }: Pick<
    ListTableProps<{ id: string }>,
    'searchFields' | 'statusOptions' | 'selectFilters' | 'hiddenFilters'
  > & {
    columns: ListColumn<T>[];
  },
): ListQuery {
  const sortFields = columns.flatMap((column) => (column.sortField ? [column.sortField] : []));
  const sort = pickAllowed(params.get('sort'), sortFields);
  const order = pickAllowed(params.get('order'), ['asc', 'desc']) as SortOrder | null;
  const filters: Record<string, string> = {};

  for (const filter of selectFilters) {
    const value = pickAllowed(
      params.get(filter.param),
      filter.options.map((option) => option.value),
    );

    if (value) {
      filters[filter.param] = value;
    }
  }

  for (const filter of hiddenFilters) {
    const value = pickAllowed(params.get(filter.param), filter.values);

    if (value) {
      filters[filter.param] = value;
    }
  }

  return {
    field:
      pickAllowed(
        params.get('field'),
        searchFields.map((option) => option.value),
      ) ?? 'all',
    order: sort ? order : null,
    filters,
    page: parsePageNumber(params.get('page')),
    q: (params.get('q') ?? '').trim().slice(0, 100),
    size: parsePageSize(params.get('size')),
    sort: order ? sort : null,
    status: pickAllowed(
      params.get('status'),
      (statusOptions ?? []).map((option) => option.value),
    ),
  };
}

// 백오피스 공통 목록 표. 검색 항목·검색어·상태 필터·정렬·페이지는 주소에 남긴다.
export function ListTable<T extends { id: string }, D extends Paginated<T> = Paginated<T>>({
  title,
  unit,
  searchFields,
  statusOptions,
  selectFilters,
  hiddenFilters,
  columns,
  defaultSort,
  rowLink,
  load,
  emptyText,
  minWidth,
  addLink,
  rowClassName,
  summary,
  mobileCard,
}: ListTableProps<T, D>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = parseListQuery(searchParams, {
    columns,
    hiddenFilters,
    searchFields,
    selectFilters,
    statusOptions,
  });
  const queryKey = toListParams(query);
  const [searchText, setSearchText] = useState(query.q);
  const [searchField, setSearchField] = useState(query.field);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<ListLoadState<T, D>>({ kind: 'loading' });

  useEffect(() => {
    setSearchText(query.q);
    setSearchField(query.field);
  }, [query.q, query.field]);

  // query는 매번 새 객체이므로, 같은 쿼리인지는 쿼리 문자열(queryKey)로 본다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: queryKey stands for query.
  useEffect(() => {
    let isActive = true;
    setState({ kind: 'loading' });
    void reloadKey;

    load(query)
      .then((data) => {
        if (isActive) {
          setState({ data, kind: 'loaded' });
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
  }, [load, queryKey, reloadKey]);

  function updateQuery(next: Partial<ListQuery>) {
    const params = toListParams({ ...query, ...next });
    router.replace(params ? `${pathname}?${params}` : pathname, { scroll: false });
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateQuery({ field: searchField, page: 1, q: searchText.trim() });
  }

  // 같은 열을 다시 누르면 방향을 바꾸고, 다른 열은 그 열의 첫 방향으로 정렬한다.
  function handleSort(column: ListColumn<T>) {
    const field = column.sortField as string;
    const current = query.sort ?? defaultSort.field;
    const currentOrder = query.order ?? defaultSort.order;
    const order: SortOrder =
      current === field ? (currentOrder === 'asc' ? 'desc' : 'asc') : (column.firstOrder ?? 'asc');
    updateQuery({ order, page: 1, sort: field });
  }

  const activeSort = query.sort ?? defaultSort.field;
  const activeOrder = query.order ?? defaultSort.order;
  const filterValues = query.filters ?? {};
  const hasFilter = Boolean(query.q || query.status || Object.keys(filterValues).length > 0);
  const retry = () => setReloadKey((key) => key + 1);
  const setFilter = (param: string, value: string | null) => {
    const { [param]: _removed, ...rest } = filterValues;
    updateQuery({ filters: value ? { ...rest, [param]: value } : rest, page: 1 });
  };

  return (
    <ListView
      activeOrder={activeOrder}
      activeSort={activeSort}
      addLink={addLink}
      columns={columns}
      emptyText={emptyText}
      filterBar={
        <ListFilterBar
          hasFilter={hasFilter}
          filterValues={filterValues}
          onFilterChange={setFilter}
          onReset={() => updateQuery({ field: 'all', filters: {}, page: 1, q: '', status: null })}
          onSearchFieldChange={setSearchField}
          onSearchTextChange={setSearchText}
          onStatusChange={(status) => updateQuery({ page: 1, status })}
          onSubmit={handleSearch}
          searchField={searchField}
          searchFields={searchFields}
          searchText={searchText}
          selectFilters={selectFilters}
          status={query.status}
          statusOptions={statusOptions}
          title={title}
        />
      }
      hasFilter={hasFilter}
      listQuery={queryKey ? `?${queryKey}` : ''}
      minWidth={minWidth}
      mobileCard={mobileCard}
      onPage={(nextPage) => updateQuery({ page: nextPage })}
      onPageSize={(size) => updateQuery({ page: 1, size })}
      onRetry={retry}
      onSort={handleSort}
      pageSize={query.size}
      rowClassName={rowClassName}
      rowLink={rowLink}
      state={state}
      summary={
        summary && state.kind === 'loaded'
          ? summary({ data: state.data, filters: filterValues, setFilter })
          : null
      }
      title={title}
      unit={unit}
    />
  );
}
