'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { FormField } from '@/components/form-field';
import {
  GoodplaceCustomerPicker,
  type PickedCustomer,
} from '@/components/goodplace-customer-picker';
import { Icon } from '@/components/icon';
import { ManwonInput } from '@/components/manwon-input';
import { AdminApiError } from '@/lib/admin-auth-api';
import { getSeoulToday } from '@/lib/choidolsang-inquiries-api';
import {
  createMeeting,
  INFLOW_SOURCE_LABELS,
  type InflowSource,
  MEETING_LATER_SECTION_ID,
  type MeetingDetail,
  type MeetingFieldsInput,
  updateMeeting,
} from '@/lib/goodplace-cases-api';
import {
  formatDecimal,
  formatManwon,
  parseDecimalText,
  parseManwonText,
  pyeongToSquareMeters,
  toDecimalText,
  toManwonText,
} from '@/lib/goodplace-format';
import { scheduleDayHref } from '@/lib/goodplace-schedule-links';
import {
  chipClassName,
  ERROR_BOX_CLASS_NAME,
  FOCUS_CLASS_NAME,
  FORM_SECTION_TITLE_CLASS_NAME,
  HERO_CLASS_NAME,
  INPUT_CLASS_NAME,
  INPUT_TEXTAREA_CLASS_NAME,
  INPUT_UNIT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 미팅 폼 (docs/design/goodplace-schedule-modal.md 3-1·3-2·3-4).
// 필수는 고객·제목·첫 미팅 일시(새 미팅만)뿐이고, 나머지는 '나중에 채워도 돼요' 묶음에 둔다.
// 새 미팅은 그 묶음을 접어 두고, 수정 폼은 늘 펼친다. 첫 미팅 일시는 수정 폼에 없다(미팅 일정에서 고친다).

const INFLOW_SOURCES: InflowSource[] = ['naver_land', 'instagram', 'other'];

const LATER_FIELDS_ID = 'later-fields';

type FormValues = {
  customer: PickedCustomer | null;
  title: string;
  interestArea: string;
  desiredBusiness: string;
  pyeongMinText: string;
  pyeongMaxText: string;
  desiredFloor: string;
  rentText: string;
  depositText: string;
  premiumText: string;
  inflowSource: InflowSource | null;
  inflowSourceDetail: string;
  meetDate: string;
  meetTime: string;
  content: string;
};

function manwonText(value: number | null): string {
  return value === null ? '' : toManwonText(String(value));
}

function decimalText(value: number | null): string {
  return value === null ? '' : String(value);
}

function toValues(meeting?: MeetingDetail, initialDate?: string | null): FormValues {
  return {
    content: '',
    customer: meeting?.customer ?? null,
    depositText: manwonText(meeting?.maxDeposit ?? null),
    desiredBusiness: meeting?.desiredBusiness ?? '',
    desiredFloor: meeting?.desiredFloor ?? '',
    inflowSource: meeting?.inflowSource ?? null,
    inflowSourceDetail: meeting?.inflowSourceDetail ?? '',
    interestArea: meeting?.interestArea ?? '',
    // 첫 미팅 일시는 새 미팅에서만 받는다. 일정 화면에서 왔으면 그날로 채우고 시간은 비워 둔다.
    meetDate: initialDate ?? getSeoulToday(),
    meetTime: '',
    premiumText: manwonText(meeting?.maxPremium ?? null),
    pyeongMaxText: decimalText(meeting?.desiredPyeongMax ?? null),
    pyeongMinText: decimalText(meeting?.desiredPyeongMin ?? null),
    rentText: manwonText(meeting?.desiredRent ?? null),
    title: meeting?.title ?? '',
  };
}

/** 선택 묶음에 넣은 칸 수 (접힌 묶음의 설명에 보인다) */
function countLaterValues(values: FormValues): number {
  return [
    values.inflowSource !== null,
    Boolean(values.interestArea.trim()),
    Boolean(values.desiredBusiness.trim()),
    Boolean(values.pyeongMinText || values.pyeongMaxText),
    Boolean(values.desiredFloor.trim()),
    Boolean(values.rentText),
    Boolean(values.depositText),
    Boolean(values.premiumText),
    Boolean(values.content.trim()),
  ].filter(Boolean).length;
}

/** 희망 평수는 둘 다 비우거나 둘 다 넣는다. */
function isPyeongHalfFilled(values: FormValues): boolean {
  return Boolean(values.pyeongMinText) !== Boolean(values.pyeongMaxText);
}

const PYEONG_HALF_TEXT = '희망 평수는 최소와 최대를 함께 넣어 주세요.';

function firstMissing(values: FormValues, isEdit: boolean): string | null {
  const required: [boolean, string][] = [
    [values.customer !== null, '고객 찾기나 고객 추가로 고객을 골라 주세요.'],
    [Boolean(values.title.trim()), '제목을 입력해 주세요.'],
    [isEdit || Boolean(values.meetDate && values.meetTime), '첫 미팅 날짜와 시간을 입력해 주세요.'],
    [
      values.inflowSource !== 'other' || Boolean(values.inflowSourceDetail.trim()),
      '기타 유입 경로를 적어 주세요.',
    ],
    [!isPyeongHalfFilled(values), PYEONG_HALF_TEXT],
  ];

  return required.find(([ok]) => !ok)?.[1] ?? null;
}

function textOrNull(text: string): string | null {
  return text.trim() || null;
}

function buildFields(values: FormValues, isEdit: boolean): MeetingFieldsInput | string {
  const missing = firstMissing(values, isEdit);

  if (missing) {
    return missing;
  }

  const min = parseDecimalText(values.pyeongMinText);
  const max = parseDecimalText(values.pyeongMaxText);

  if (min !== null && max !== null && min > max) {
    return '희망 평수는 작은 값부터 큰 값 순서로 입력해 주세요.';
  }

  // 빈 선택 칸은 null로 보낸다(0으로 바꾸지 않는다).
  return {
    desiredBusiness: textOrNull(values.desiredBusiness),
    desiredFloor: textOrNull(values.desiredFloor),
    desiredPyeongMax: max,
    desiredPyeongMin: min,
    desiredRent: parseManwonText(values.rentText),
    inflowSource: values.inflowSource,
    inflowSourceDetail: values.inflowSource === 'other' ? values.inflowSourceDetail.trim() : null,
    interestArea: textOrNull(values.interestArea),
    maxDeposit: parseManwonText(values.depositText),
    maxPremium: parseManwonText(values.premiumText),
    title: values.title.trim(),
  };
}

function submitErrorText(error: unknown): string {
  return error instanceof AdminApiError && error.status === 400
    ? '입력한 내용을 다시 확인해 주세요.'
    : '미팅을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

function PyeongRange({
  idPrefix,
  values,
  onChange,
}: {
  idPrefix: string;
  values: FormValues;
  onChange: (field: 'pyeongMinText' | 'pyeongMaxText', text: string) => void;
}) {
  const min = parseDecimalText(values.pyeongMinText);
  const max = parseDecimalText(values.pyeongMaxText);
  const isHalf = isPyeongHalfFilled(values);
  const errorId = `${idPrefix}-pyeong-error`;
  const input = (field: 'pyeongMinText' | 'pyeongMaxText', label: string) => (
    <div className="relative w-28">
      <input
        aria-describedby={isHalf ? errorId : undefined}
        aria-invalid={isHalf && !values[field] ? true : undefined}
        aria-label={label}
        className={`${INPUT_CLASS_NAME} pr-9 text-right tabular-nums`}
        id={field === 'pyeongMinText' ? `${idPrefix}-pyeong` : undefined}
        inputMode="decimal"
        onChange={(event) => onChange(field, toDecimalText(event.target.value))}
        value={values[field]}
      />
      <span className={INPUT_UNIT_CLASS_NAME}>평</span>
    </div>
  );

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {input('pyeongMinText', '희망 평수 최소')}
        <span className="text-[var(--muted)]">~</span>
        {input('pyeongMaxText', '희망 평수 최대')}
        <span className="text-sm text-[var(--muted)] tabular-nums">
          {min && max
            ? `약 ${formatDecimal(pyeongToSquareMeters(min))}~${formatDecimal(pyeongToSquareMeters(max))}㎡`
            : '㎡로 환산해 보여 줍니다'}
        </span>
      </div>
      {isHalf ? (
        <p className="text-xs text-[var(--error)]" id={errorId}>
          {PYEONG_HALF_TEXT}
        </p>
      ) : null}
    </div>
  );
}

/** 선택 묶음 안 작은 머리와 칸들 */
function LaterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <h4 className="text-[13px] font-bold text-[var(--muted)]">{title}</h4>
      {children}
    </section>
  );
}

/** 미팅 상세 [정보 채우기](#later)로 오면 선택 묶음으로 내려가 첫 빈 칸에 포커스를 준다. */
function useFocusLaterSection(isEdit: boolean, laterRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!isEdit || window.location.hash !== `#${MEETING_LATER_SECTION_ID}`) {
      return;
    }

    const section = laterRef.current;

    if (!section) {
      return;
    }

    section.scrollIntoView({ block: 'start' });
    const fields = Array.from(
      section.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'),
    );
    const target: HTMLElement | null =
      fields.find((field) => !field.value) ?? section.querySelector('button');
    target?.focus({ preventScroll: true });
  }, [isEdit, laterRef]);
}

/** [취소]로 갈 곳: 수정은 미팅 상세, 일정에서 온 새 미팅은 그날 모달, 나머지는 미팅 목록 */
function getCancelHref(meeting: MeetingDetail | undefined, initialDate?: string | null): string {
  if (meeting) {
    return `/goodplace/meetings/${meeting.code}`;
  }

  return initialDate ? scheduleDayHref(initialDate) : '/goodplace/meetings';
}

export function GoodplaceMeetingForm({
  meeting,
  initialCustomerCode,
  initialDate,
}: {
  meeting?: MeetingDetail;
  initialCustomerCode?: string | null;
  /** 일정 화면에서 온 날짜(?date=). 있으면 첫 미팅 날짜를 채우고 저장·취소 뒤 그날 모달로 돌아간다 */
  initialDate?: string | null;
}) {
  const router = useRouter();
  const idPrefix = useId();
  const isEdit = meeting !== undefined;
  const [values, setValues] = useState(() => toValues(meeting, initialDate));
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 새 미팅은 선택 묶음을 접어 둔다. 접어도 넣은 값은 그대로 두고 저장 때 보낸다.
  const [isLaterOpen, setIsLaterOpen] = useState(isEdit);
  const laterRef = useRef<HTMLElement>(null);
  const id = (field: string) => `${idPrefix}-${field}`;
  const deposit = parseManwonText(values.depositText);
  const premium = parseManwonText(values.premiumText);
  const laterCount = countLaterValues(values);

  useFocusLaterSection(isEdit, laterRef);

  function update<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = buildFields(values, isEdit);

    if (typeof fields === 'string') {
      setErrorMessage(fields);

      // 접힌 선택 묶음의 칸 때문이면 펼쳐서 고칠 칸을 보여 준다.
      if (fields.includes('유입 경로') || fields.includes('희망 평수')) {
        setIsLaterOpen(true);
      }

      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const saved = isEdit
        ? await updateMeeting(meeting.code, fields)
        : await createMeeting({
            ...fields,
            content: textOrNull(values.content),
            customerCode: (values.customer as PickedCustomer).code,
            meetAt: `${values.meetDate}T${values.meetTime}:00+09:00`,
          });
      // 일정 화면에서 왔으면 저장한 첫 미팅 날의 모달로 돌아간다(새 첫 미팅 줄이 저장 확인이다).
      router.push(
        !isEdit && initialDate
          ? scheduleDayHref(values.meetDate)
          : `/goodplace/meetings/${saved.code}`,
      );
    } catch (error) {
      setErrorMessage(submitErrorText(error));
      setIsSubmitting(false);
    }
  }

  const cancelHref = getCancelHref(meeting, initialDate);

  const laterFields = (
    <div className="flex flex-col gap-6" id={LATER_FIELDS_ID}>
      <LaterGroup title="유입 경로">
        <FormField label="유입 경로">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              {INFLOW_SOURCES.map((source) => {
                const isPressed = values.inflowSource === source;

                return (
                  <button
                    aria-pressed={isPressed}
                    className={chipClassName(isPressed, 'card')}
                    key={source}
                    // 눌린 칩을 다시 누르면 풀린다(유입 경로를 비울 수 있다).
                    onClick={() => update('inflowSource', isPressed ? null : source)}
                    type="button"
                  >
                    {INFLOW_SOURCE_LABELS[source]}
                  </button>
                );
              })}
            </div>
            {values.inflowSource === 'other' ? (
              <input
                aria-label="기타 유입 경로"
                aria-required="true"
                className={`${INPUT_CLASS_NAME} sm:w-64`}
                maxLength={100}
                onChange={(e) => update('inflowSourceDetail', e.target.value)}
                placeholder="유입 경로 직접 입력"
                value={values.inflowSourceDetail}
              />
            ) : null}
          </div>
        </FormField>
      </LaterGroup>

      <LaterGroup title="희망 조건">
        <FormField htmlFor={id('area')} label="관심 상권">
          <input
            className={INPUT_CLASS_NAME}
            id={id('area')}
            maxLength={200}
            onChange={(e) => update('interestArea', e.target.value)}
            value={values.interestArea}
          />
        </FormField>
        <FormField htmlFor={id('business')} label="희망 업종">
          <input
            className={INPUT_CLASS_NAME}
            id={id('business')}
            maxLength={200}
            onChange={(e) => update('desiredBusiness', e.target.value)}
            value={values.desiredBusiness}
          />
        </FormField>
        <FormField htmlFor={id('pyeong')} label="희망 평수">
          <PyeongRange
            idPrefix={idPrefix}
            onChange={(field, text) => update(field, text)}
            values={values}
          />
        </FormField>
        <FormField htmlFor={id('floor')} label="희망 층수">
          <input
            className={`${INPUT_CLASS_NAME} sm:w-48`}
            id={id('floor')}
            maxLength={50}
            onChange={(e) => update('desiredFloor', e.target.value)}
            placeholder="예: 1층, 1~2층"
            value={values.desiredFloor}
          />
        </FormField>
      </LaterGroup>

      <LaterGroup title="금액">
        <FormField htmlFor={id('rent')} label="희망 임대료">
          <ManwonInput
            id={id('rent')}
            onChange={(text) => update('rentText', text)}
            value={values.rentText}
          />
        </FormField>
        <FormField htmlFor={id('deposit')} label="최대 가용 보증금">
          <ManwonInput
            id={id('deposit')}
            onChange={(text) => update('depositText', text)}
            value={values.depositText}
          />
        </FormField>
        <FormField htmlFor={id('premium')} label="최대 가용 권리금">
          <ManwonInput
            id={id('premium')}
            onChange={(text) => update('premiumText', text)}
            value={values.premiumText}
          />
        </FormField>
        <FormField label="예산">
          <p className="flex h-11 items-center text-[15px] font-bold tabular-nums sm:w-56 sm:justify-end sm:pr-3.5">
            {/* 예산은 보증금·권리금이 둘 다 있을 때만 계산한다(한쪽을 0으로 치지 않는다). */}
            {deposit !== null && premium !== null ? formatManwon(deposit + premium) : '-'}
          </p>
        </FormField>
      </LaterGroup>

      {isEdit ? null : (
        <LaterGroup title="미팅 내용">
          <FormField
            hint="넣으면 미팅 기록의 첫 줄이 돼요. 비우면 기록 없이 만들어요."
            htmlFor={id('content')}
            label="미팅 내용"
          >
            <textarea
              className={`${INPUT_TEXTAREA_CLASS_NAME} min-h-40`}
              id={id('content')}
              maxLength={5000}
              onChange={(e) => update('content', e.target.value)}
              value={values.content}
            />
          </FormField>
        </LaterGroup>
      )}
    </div>
  );

  return (
    <form
      aria-label={isEdit ? '미팅 수정' : '새 미팅'}
      className={HERO_CLASS_NAME}
      onSubmit={handleSubmit}
    >
      <fieldset className="flex flex-col gap-8" disabled={isSubmitting}>
        <legend className="sr-only">미팅 정보</legend>

        <section className="flex flex-col gap-5">
          <h3 className={FORM_SECTION_TITLE_CLASS_NAME}>미팅</h3>
          <FormField label="고객" required>
            {isEdit ? (
              <p className="flex h-11 items-center gap-3 text-[15px] font-semibold">
                {meeting.customer.name}
                <span
                  className="font-mono text-xs font-medium text-[var(--muted)]/70"
                  translate="no"
                >
                  {meeting.customer.code}
                </span>
              </p>
            ) : (
              <GoodplaceCustomerPicker
                initialCode={initialCustomerCode}
                onChange={(customer) => update('customer', customer)}
                value={values.customer}
              />
            )}
          </FormField>
          <FormField htmlFor={id('title')} label="제목" required>
            <input
              className={INPUT_CLASS_NAME}
              id={id('title')}
              maxLength={100}
              onChange={(e) => update('title', e.target.value)}
              placeholder="예: 연남동 카페 자리"
              required
              value={values.title}
            />
          </FormField>
          {isEdit ? null : (
            <FormField htmlFor={id('meet-date')} label="첫 미팅 일시" required>
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label="첫 미팅 날짜"
                  className={`${INPUT_CLASS_NAME} sm:w-48`}
                  id={id('meet-date')}
                  onChange={(e) => update('meetDate', e.target.value)}
                  required
                  type="date"
                  value={values.meetDate}
                />
                <input
                  aria-label="첫 미팅 시간"
                  className={`${INPUT_CLASS_NAME} sm:w-36`}
                  onChange={(e) => update('meetTime', e.target.value)}
                  required
                  step={600}
                  type="time"
                  value={values.meetTime}
                />
              </div>
            </FormField>
          )}
        </section>

        <section className="flex flex-col gap-5" id={MEETING_LATER_SECTION_ID} ref={laterRef}>
          {isEdit ? (
            <h3 className={FORM_SECTION_TITLE_CLASS_NAME}>나중에 채워도 돼요</h3>
          ) : (
            <button
              aria-controls={LATER_FIELDS_ID}
              aria-expanded={isLaterOpen}
              className={`group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--background)] px-4 py-3.5 text-left transition hover:bg-[var(--line)]/60 ${FOCUS_CLASS_NAME}`}
              onClick={() => setIsLaterOpen((open) => !open)}
              type="button"
            >
              <span className="min-w-0">
                <span className="block text-[15px] font-bold">나중에 채워도 돼요</span>
                <span className="block text-[13px] text-[var(--muted)]">
                  {!isLaterOpen && laterCount > 0
                    ? `${laterCount}칸 입력함`
                    : '유입 경로, 희망 조건, 금액, 미팅 내용'}
                </span>
              </span>
              <Icon
                className="size-4 shrink-0 text-[var(--muted)] transition group-aria-expanded:rotate-180"
                name="chevron-down"
              />
            </button>
          )}
          {/* 접혀도 입력칸은 남겨 두고 숨기기만 한다(넣은 값이 그대로 저장된다). */}
          <div hidden={!isLaterOpen}>{laterFields}</div>
        </section>
      </fieldset>

      <footer className="mt-8 flex flex-col gap-3">
        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Link className={SECONDARY_BUTTON_CLASS_NAME} href={cancelHref}>
            취소
          </Link>
          <button className={PRIMARY_BUTTON_CLASS_NAME} disabled={isSubmitting} type="submit">
            {isSubmitting ? '저장 중...' : isEdit ? '저장' : '미팅 만들기'}
          </button>
        </div>
      </footer>
    </form>
  );
}
