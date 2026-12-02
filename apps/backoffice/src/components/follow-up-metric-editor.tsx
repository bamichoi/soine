'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { FormField } from '@/components/form-field';
import { Icon } from '@/components/icon';
import { Chip } from '@/components/page-parts';
import {
  AGGREGATION_LABELS,
  changeMetricObject,
  FILTER_VALUE_MAX,
  FILTERS_MAX,
  type FilterDraft,
  findObject,
  findProperty,
  isBooleanProperty,
  isNumericProperty,
  isTimeProperty,
  METRIC_LABEL_MAX,
  type MetricDraft,
  newFilterDraft,
  objectDisplayName,
  propertyDisplayName,
  splitByDisplayName,
} from '@/lib/agent-follow-up-start';
import type { FollowUpAggregation, MetricObjectType, MetricProperty } from '@/lib/agent-types';
import { ICON_BUTTON_CLASS_NAME, INPUT_CLASS_NAME, SMALL_BUTTON_CLASS_NAME } from '@/lib/ui';

// 지표 세부 칸 (docs/design/follow-up-start.md 4-4-2). 대상·세는 방법·값 속성·조건·기준 시각·실행 전과 비교.
// 합계·평균은 숫자 속성만, 기준 시각은 날짜·시각 속성만 고를 수 있다(규칙의 주인은 단델리온, ADR-0023 3).

const SELECT_CLASS_NAME = `${INPUT_CLASS_NAME} cursor-pointer appearance-none pr-10`;
const FIELD_ERROR_CLASS_NAME = 'text-xs text-[var(--error)]';
const ROW_CLASS_NAME = 'grid gap-2 sm:grid-cols-[9rem_1fr] sm:gap-4';
const AGGREGATIONS: FollowUpAggregation[] = ['count', 'sum', 'avg'];

function SelectBox({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-w-0">
      {children}
      <Icon
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-[var(--muted)]"
        name="chevron-down"
      />
    </div>
  );
}

/** 속성 select 항목: 표시 이름 있는 것 먼저, 없는 것은 "표시 이름 없음" 묶음 */
function PropertyOptions({ properties }: { properties: MetricProperty[] }) {
  const { named, raw } = splitByDisplayName(
    properties,
    (property) => property.displayName.trim() || property.name,
  );

  return (
    <>
      {named.map((property) => (
        <option key={property.name} value={property.name}>
          {propertyDisplayName(property)}
        </option>
      ))}
      {raw.length > 0 ? (
        <optgroup label="표시 이름 없음">
          {raw.map((property) => (
            <option key={property.name} value={property.name}>
              {propertyDisplayName(property)}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}

type FollowUpMetricEditorProps = {
  id: string;
  metric: MetricDraft;
  objects: MetricObjectType[];
  onChange: (metric: MetricDraft) => void;
  labelError?: string;
  /** 조건 id → 오류 문구(형식 오류) */
  filterErrors: Record<string, string>;
};

export function FollowUpMetricEditor({
  id,
  metric,
  objects,
  onChange,
  labelError,
  filterErrors,
}: FollowUpMetricEditorProps) {
  const baseId = useId();
  const object = findObject(objects, metric.objectTypeId);
  const update = (patch: Partial<MetricDraft>) => onChange({ ...metric, ...patch });

  return (
    <div className="flex flex-col gap-4 pt-1" id={id}>
      <LabelField
        error={labelError}
        id={`${baseId}-label`}
        onChange={(label) => update({ label })}
        value={metric.label}
      />
      <ObjectField
        id={`${baseId}-object`}
        objects={objects}
        onChange={(objectTypeId) => onChange(changeMetricObject(metric, objectTypeId))}
        value={metric.objectTypeId}
      />
      <AggregationField
        id={`${baseId}-aggregation`}
        onChange={(aggregation) =>
          update({ aggregation, property: aggregation === 'count' ? '' : metric.property })
        }
        value={metric.aggregation}
      />
      {metric.aggregation !== 'count' ? (
        <PropertySelectField
          id={`${baseId}-property`}
          label="값 속성"
          object={object}
          onChange={(property) => update({ property })}
          pick={isNumericProperty}
          placeholder="숫자 속성 고르기"
          required
          value={metric.property}
        />
      ) : null}
      <FilterList
        filterErrors={filterErrors}
        filters={metric.filters}
        object={object}
        onChange={(filters) => update({ filters })}
      />
      <PropertySelectField
        id={`${baseId}-time`}
        label="기준 시각"
        object={object}
        onChange={(timeProperty) =>
          update({
            compareBefore: timeProperty === '' ? false : metric.compareBefore,
            timeProperty,
          })
        }
        pick={isTimeProperty}
        placeholder="없음 (지금 값을 봐요)"
        value={metric.timeProperty}
      />
      <CompareField
        checked={metric.timeProperty !== '' && metric.compareBefore}
        enabled={metric.timeProperty !== ''}
        hintId={`${baseId}-compare-hint`}
        onChange={(compareBefore) => update({ compareBefore })}
      />
    </div>
  );
}

function LabelField({
  id,
  value,
  error,
  onChange,
}: {
  id: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const errorId = `${id}-error`;

  return (
    <FormField htmlFor={id} label="지표 이름" required>
      <input
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        className={INPUT_CLASS_NAME}
        id={id}
        maxLength={METRIC_LABEL_MAX}
        onChange={(event) => onChange(event.target.value)}
        placeholder="예: 주말 예약 건수"
        required
        value={value}
      />
      {error ? (
        <p className={FIELD_ERROR_CLASS_NAME} id={errorId}>
          {error}
        </p>
      ) : null}
    </FormField>
  );
}

function ObjectField({
  id,
  objects,
  value,
  onChange,
}: {
  id: string;
  objects: MetricObjectType[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { named, raw } = splitByDisplayName(objects, (item) => item.label);

  return (
    <FormField htmlFor={id} label="대상" required>
      <SelectBox>
        <select
          className={SELECT_CLASS_NAME}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          required
          value={value}
        >
          <option value="">대상 고르기</option>
          {named.map((item) => (
            <option key={item.id} value={item.id}>
              {objectDisplayName(item)}
            </option>
          ))}
          {raw.length > 0 ? (
            <optgroup label="표시 이름 없음">
              {raw.map((item) => (
                <option key={item.id} value={item.id}>
                  {objectDisplayName(item)}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </SelectBox>
    </FormField>
  );
}

function AggregationField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: FollowUpAggregation;
  onChange: (value: FollowUpAggregation) => void;
}) {
  return (
    <fieldset aria-labelledby={id} className={ROW_CLASS_NAME}>
      <span className="pt-2 text-sm font-semibold" id={id}>
        세는 방법
      </span>
      <div className="flex flex-wrap gap-2">
        {AGGREGATIONS.map((aggregation) => (
          <Chip
            key={aggregation}
            onClick={() => onChange(aggregation)}
            place="card"
            pressed={value === aggregation}
          >
            {AGGREGATION_LABELS[aggregation]}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}

/** 값 속성(숫자만)·기준 시각(날짜·시각만) select. 고른 속성에 설명이 있으면 힌트로 */
function PropertySelectField({
  id,
  label,
  object,
  value,
  pick,
  placeholder,
  required = false,
  onChange,
}: {
  id: string;
  label: string;
  object: MetricObjectType | null;
  value: string;
  pick: (property: MetricProperty) => boolean;
  placeholder: string;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  const selected = findProperty(object, value);
  // 값 속성은 대상을 고르기 전에 안내 문구를, 기준 시각은 늘 "없음"을 첫 항목으로 둔다.
  const first = object || !required ? placeholder : '대상을 먼저 골라 주세요';

  return (
    <FormField
      hint={selected?.description || undefined}
      htmlFor={id}
      label={label}
      required={required}
    >
      <SelectBox>
        <select
          className={SELECT_CLASS_NAME}
          disabled={!object}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          value={value}
        >
          <option value="">{first}</option>
          <PropertyOptions properties={(object?.properties ?? []).filter(pick)} />
        </select>
      </SelectBox>
    </FormField>
  );
}

function CompareField({
  checked,
  enabled,
  hintId,
  onChange,
}: {
  checked: boolean;
  enabled: boolean;
  hintId: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={ROW_CLASS_NAME}>
      <span aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <label
          className={`inline-flex min-h-11 items-center gap-2.5 text-sm font-semibold ${
            enabled ? 'cursor-pointer' : 'cursor-default opacity-60'
          }`}
        >
          <input
            aria-describedby={enabled ? undefined : hintId}
            checked={checked}
            className="size-[18px] cursor-pointer accent-[var(--brand)] disabled:cursor-default"
            disabled={!enabled}
            onChange={(event) => onChange(event.target.checked)}
            type="checkbox"
          />
          실행 전 같은 기간과 비교해요
        </label>
        {enabled ? null : (
          <p className="text-xs text-[var(--muted)]" id={hintId}>
            기준 시각을 고르면 쓸 수 있어요.
          </p>
        )}
      </div>
    </div>
  );
}

function filterHint(count: number): string | null {
  if (count >= FILTERS_MAX) {
    return '조건은 20개까지예요.';
  }

  return count === 0 ? '조건이 없으면 모든 건을 세요.' : null;
}

/** 조건 목록. 더하면 새 줄 속성 select, 지우면 위 줄(없으면 추가 버튼)로 포커스(디자인 4-4-2) */
function FilterList({
  filters,
  object,
  filterErrors,
  onChange,
}: {
  filters: FilterDraft[];
  object: MetricObjectType | null;
  filterErrors: Record<string, string>;
  onChange: (filters: FilterDraft[]) => void;
}) {
  const baseId = useId();
  const [blurred, setBlurred] = useState<Set<string>>(() => new Set());
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const filterRefs = useRef(new Map<string, HTMLSelectElement>());
  const addButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (focusTarget === null) {
      return;
    }

    if (focusTarget === 'add') {
      addButtonRef.current?.focus();
    } else {
      filterRefs.current.get(focusTarget)?.focus();
    }

    setFocusTarget(null);
  }, [focusTarget]);

  function addFilter() {
    const filter = newFilterDraft();
    onChange([...filters, filter]);
    setFocusTarget(filter.id);
  }

  function removeFilter(index: number) {
    const previous = filters[index - 1];
    onChange(filters.filter((_, position) => position !== index));
    setFocusTarget(previous ? previous.id : 'add');
  }

  function registerSelect(filterId: string, element: HTMLSelectElement | null) {
    if (element) {
      filterRefs.current.set(filterId, element);
    } else {
      filterRefs.current.delete(filterId);
    }
  }

  return (
    <div className={ROW_CLASS_NAME}>
      <span className="pt-2 text-sm font-semibold">조건</span>
      <div className="flex min-w-0 flex-col gap-2">
        {filters.map((filter, index) => (
          <FilterRow
            blurred={blurred.has(filter.id)}
            error={filterErrors[filter.id]}
            errorId={`${baseId}-filter-${filter.id}-error`}
            filter={filter}
            key={filter.id}
            number={index + 1}
            object={object}
            onBlur={() => setBlurred((current) => new Set(current).add(filter.id))}
            onChange={(patch) =>
              onChange(
                filters.map((item) => (item.id === filter.id ? { ...item, ...patch } : item)),
              )
            }
            onRemove={() => removeFilter(index)}
            selectRef={(element) => registerSelect(filter.id, element)}
          />
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <button
            className={SMALL_BUTTON_CLASS_NAME}
            disabled={!object || filters.length >= FILTERS_MAX}
            onClick={addFilter}
            ref={addButtonRef}
            type="button"
          >
            <Icon className="size-3.5" name="plus" />
            조건 추가
          </button>
          <p className="text-xs text-[var(--muted)]">{filterHint(filters.length)}</p>
        </div>
      </div>
    </div>
  );
}

/** 조건 한 줄: 속성 select | = | 값 | 지우기. 모바일은 속성 한 줄, 값 + 지우기 한 줄 */
function FilterRow({
  filter,
  number,
  object,
  error,
  errorId,
  blurred,
  onChange,
  onBlur,
  onRemove,
  selectRef,
}: {
  filter: FilterDraft;
  number: number;
  object: MetricObjectType | null;
  error?: string;
  errorId: string;
  blurred: boolean;
  onChange: (patch: Partial<FilterDraft>) => void;
  onBlur: () => void;
  onRemove: () => void;
  selectRef: (element: HTMLSelectElement | null) => void;
}) {
  const empty = !filter.isNull && filter.text.trim() === '';
  const message = error ?? (empty && blurred ? '값을 적어 주세요.' : undefined);

  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_32px] items-center gap-2 md:grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)_32px]">
        <div className="col-span-2 md:col-span-1">
          <SelectBox>
            <select
              aria-label={`조건 ${number} 속성`}
              className={SELECT_CLASS_NAME}
              onChange={(event) =>
                onChange({ isNull: false, property: event.target.value, text: '' })
              }
              ref={selectRef}
              value={filter.property}
            >
              <option value="">속성 고르기</option>
              <PropertyOptions properties={object?.properties ?? []} />
            </select>
          </SelectBox>
        </div>
        <span
          aria-hidden="true"
          className="hidden text-center font-bold text-[var(--muted)] md:block"
        >
          =
        </span>
        <FilterValueInput
          errorId={message ? errorId : undefined}
          filter={filter}
          label={`조건 ${number} 값`}
          onBlur={onBlur}
          onChange={(text) => onChange({ isNull: false, text })}
          property={findProperty(object, filter.property)}
        />
        <button
          aria-label={`조건 ${number} 지우기`}
          className={ICON_BUTTON_CLASS_NAME}
          onClick={onRemove}
          type="button"
        >
          <Icon className="size-4" name="x" />
        </button>
      </div>
      {message ? (
        <p className={`mt-1 ${FIELD_ERROR_CLASS_NAME}`} id={errorId}>
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** 값 칸: 참거짓 속성은 예/아니오 select, 숫자는 decimal 입력, 그 밖은 글 칸(200자) */
function FilterValueInput({
  filter,
  property,
  label,
  errorId,
  onChange,
  onBlur,
}: {
  filter: FilterDraft;
  property: MetricProperty | null;
  label: string;
  errorId?: string;
  onChange: (text: string) => void;
  onBlur: () => void;
}) {
  const common = {
    'aria-describedby': errorId,
    'aria-invalid': errorId ? true : undefined,
    'aria-label': label,
    onBlur,
  };

  if (property && isBooleanProperty(property)) {
    return (
      <SelectBox>
        <select
          {...common}
          className={SELECT_CLASS_NAME}
          onChange={(event) => onChange(event.target.value)}
          value={filter.isNull ? '' : filter.text}
        >
          <option value="">{filter.isNull ? '비어 있음' : '고르기'}</option>
          <option value="true">예</option>
          <option value="false">아니오</option>
        </select>
      </SelectBox>
    );
  }

  return (
    <input
      {...common}
      className={INPUT_CLASS_NAME}
      inputMode={property && isNumericProperty(property) ? 'decimal' : undefined}
      maxLength={FILTER_VALUE_MAX}
      onChange={(event) => onChange(event.target.value)}
      placeholder={filter.isNull ? '비어 있음' : '값'}
      value={filter.text}
    />
  );
}
