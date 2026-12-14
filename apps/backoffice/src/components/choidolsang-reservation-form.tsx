'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { flushSync } from 'react-dom';
import { ConceptSelect } from '@/components/concept-select';
import { DataLoader } from '@/components/data-loader';
import { FormField } from '@/components/form-field';
import { Icon } from '@/components/icon';
import { Notice } from '@/components/page-parts';
import { StringListInput } from '@/components/string-list-input';
import { AdminApiError } from '@/lib/admin-auth-api';
import type { ConceptOption } from '@/lib/choidolsang-concepts-api';
import {
  formatSeoulDateTime,
  getEditableInquiry,
  getFirstLine,
  getSeoulToday,
  INQUIRY_CONTENT_MAX_LENGTH,
  type InquiryDetail,
  KAKAO_NICKNAME_MAX_LENGTH,
  toSeoulDateAndTime,
} from '@/lib/choidolsang-inquiries-api';
import {
  conceptTotalText,
  createExpenseRow,
  type ExpenseRow,
  formatCompletedMonth,
  getIncomeAmount,
  shiftTotalText,
  sumExpenseRows,
  toExpenseInputs,
  toExpenseRows,
} from '@/lib/choidolsang-reservation-expenses';
import { SHOW_RESERVATION_EXTRA_COMPONENTS } from '@/lib/choidolsang-reservation-visibility';
import {
  BABY_GENDER_LABELS,
  BABY_GENDERS,
  type BabyGender,
  createDirectReservation,
  createReservation,
  DEFAULT_DEPOSIT_AMOUNT,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXTRA_COMPONENT_MAX_LENGTH,
  EXTRA_COMPONENTS_MAX_COUNT,
  type ExpenseCategory,
  getReservation,
  RESERVATION_AMOUNT_MAX,
  RESERVATION_ASSIGNEE_LABELS,
  RESERVATION_ASSIGNEES,
  RESERVATION_EXPENSES_MAX_COUNT,
  RESERVATION_REQUESTS_MAX_LENGTH,
  type Reservation,
  type ReservationAssignee,
  type ReservationFieldsInput,
  updateReservation,
} from '@/lib/choidolsang-reservations-api';
import { scheduleDayHref } from '@/lib/choidolsang-schedule-links';
import { formatWon, parseAmountText, toAmountText } from '@/lib/money';
import { formatPhone, isValidMobilePhone } from '@/lib/phone';
import { type StringListItem, toStringListItems, toStringListValues } from '@/lib/string-list';
import {
  chipClassName,
  ERROR_BOX_CLASS_NAME,
  FOCUS_CLASS_NAME,
  FORM_SECTION_TITLE_CLASS_NAME,
  HERO_CLASS_NAME,
  ICON_BUTTON_CLASS_NAME,
  INPUT_CLASS_NAME,
  INPUT_TEXTAREA_CLASS_NAME,
  INPUT_UNIT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';

const INQUIRIES_PATH = '/choidolsang/inquiries';
const RESERVATIONS_PATH = '/choidolsang/reservations';

type FormValues = {
  assignees: ReservationAssignee[];
  customerName: string;
  customerPhone: string;
  eventDate: string;
  eventTime: string;
  eventLocation: string;
  babyName: string;
  babyGender: BabyGender;
  conceptId: string;
  guestCountText: string;
  hasSnap: boolean;
  requests: string;
  extraComponents: StringListItem[];
  /** 지출 줄(ADR-0029). 금액이 빈 줄은 저장하지 않는다 */
  expenses: ExpenseRow[];
  totalText: string;
  depositText: string;
  confirmedOn: string;
  /** 바로 예약에서만 쓴다(ADR-0028). */
  kakaoNickname: string;
  /** 바로 예약에서만 쓴다. 처음 연락해 온 내용(문의의 첫 기록) */
  inquiryContent: string;
};

// 수정할 때는 저장된 예약 값으로 폼을 채운다.
function getValuesFromReservation(reservation: Reservation): FormValues {
  const event = toSeoulDateAndTime(reservation.eventAt);

  return {
    // 담당자 도입 전 예약은 비어 있으므로 저장 전에 골라야 한다.
    assignees: reservation.assignees,
    babyGender: reservation.babyGender,
    babyName: reservation.babyName,
    conceptId: reservation.concept.id,
    confirmedOn: reservation.confirmedOn,
    customerName: reservation.customerName,
    customerPhone: formatPhone(reservation.customerPhone),
    depositText: toAmountText(String(reservation.depositAmount)),
    eventDate: event.date,
    eventLocation: reservation.eventLocation,
    eventTime: event.time,
    expenses: toExpenseRows(reservation.expenses),
    extraComponents: toStringListItems(reservation.extraComponents),
    guestCountText: String(reservation.guestCount),
    hasSnap: reservation.hasSnap,
    inquiryContent: reservation.inquiryContent ?? '',
    kakaoNickname: '',
    requests: reservation.requests ?? '',
    totalText: toAmountText(String(reservation.totalAmount)),
  };
}

// 일정에서 바로 예약할 때 처음 값: 행사 날짜는 고른 날, 시간은 빈칸, 예약 확정 날짜는 오늘, 예약금 50,000원.
function getDirectInitialValues(eventDate: string): FormValues {
  return {
    assignees: [],
    babyGender: 'boy',
    babyName: '',
    conceptId: '',
    confirmedOn: getSeoulToday(),
    customerName: '',
    customerPhone: '',
    depositText: toAmountText(String(DEFAULT_DEPOSIT_AMOUNT)),
    eventDate,
    eventLocation: '',
    eventTime: '',
    expenses: [createExpenseRow()],
    extraComponents: [],
    guestCountText: '',
    hasSnap: false,
    inquiryContent: '',
    kakaoNickname: '',
    requests: '',
    totalText: '',
  };
}

// 문의에 적힌 값으로 폼 기본값을 채운다.
// 일정에서 날을 골라 왔으면(eventDate) 행사 날짜는 그날로, 시간은 문의 희망 시간으로 채운다.
function getInitialValues(inquiry: InquiryDetail, eventDate?: string): FormValues {
  const desired = inquiry.desiredReservationAt
    ? toSeoulDateAndTime(inquiry.desiredReservationAt)
    : { date: '', time: '' };
  const event = eventDate ? { date: eventDate, time: desired.time } : desired;
  const concept = inquiry.desiredConcept;

  return {
    assignees: [],
    // 아기 성별은 둘 중 하나를 반드시 고른다. 기본은 남아.
    babyGender: 'boy',
    babyName: '',
    conceptId: concept && !concept.isDeleted ? concept.id : '',
    confirmedOn: getSeoulToday(),
    customerName: '',
    customerPhone: '',
    depositText: toAmountText(String(DEFAULT_DEPOSIT_AMOUNT)),
    eventDate: event.date,
    eventLocation: inquiry.location ?? '',
    eventTime: event.time,
    expenses: [createExpenseRow()],
    extraComponents: [],
    guestCountText: '',
    hasSnap: false,
    inquiryContent: '',
    kakaoNickname: '',
    requests: '',
    totalText: '',
  };
}

function validateRequired(values: FormValues): string | null {
  if (values.assignees.length === 0) {
    return '담당자를 한 명 이상 골라 주세요.';
  }

  if (!values.customerName.trim()) {
    return '예약자 성함을 입력해 주세요.';
  }

  if (!isValidMobilePhone(values.customerPhone)) {
    return '예약자 연락처를 010-0000-0000 형식으로 입력해 주세요.';
  }

  if (!(values.eventDate && values.eventTime)) {
    return '행사 날짜와 시간을 입력해 주세요.';
  }

  if (!values.eventLocation.trim()) {
    return '행사 장소를 입력해 주세요.';
  }

  if (!values.babyName.trim()) {
    return '아기 이름을 입력해 주세요.';
  }

  if (!Number(values.guestCountText)) {
    return '참석 인원을 1명 이상 입력해 주세요.';
  }

  if (!values.conceptId) {
    return '돌상 컨셉을 골라 주세요.';
  }

  return null;
}

/** 저장 전 검사 오류. field가 있으면 그 칸을 빨갛게 표시하고 포커스한다('total' 또는 지출 줄 key). */
type FormError = { message: string; field: string | null };

const TOTAL_FIELD = 'total';
const AMOUNT_TOO_LARGE_MESSAGE = `금액은 ${formatWon(RESERVATION_AMOUNT_MAX)} 이하로 입력해 주세요.`;

/** 표시할 칸이 있으면 그 칸으로 포커스(디자인 명세 2-6) */
function focusFormField(idFor: (field: string) => string, field: string | null) {
  if (field) {
    document.getElementById(idFor(field))?.focus();
  }
}

/**
 * 지출 줄 금액 칸 표시 이름(DOM id에도 쓴다). 줄 순서로 만든다.
 * 새 줄 key는 서버와 브라우저에서 달라질 수 있어 id에 쓰지 않는다(hydration 불일치).
 */
function expenseField(index: number): string {
  return `expense-amount-${index}`;
}

/** 금액 검사: 상한 → 예약금 > 최종 결제 금액 → 지출 합계 > 최종 결제 금액 (ADR-0029, 0원 지출 허용) */
function validateAmounts(
  values: FormValues,
  totalAmount: number,
  depositAmount: number,
): FormError | null {
  if (totalAmount > RESERVATION_AMOUNT_MAX || depositAmount > RESERVATION_AMOUNT_MAX) {
    return { field: null, message: AMOUNT_TOO_LARGE_MESSAGE };
  }

  const tooLarge = values.expenses.findIndex(
    (row) => (parseAmountText(row.amountText) ?? 0) > RESERVATION_AMOUNT_MAX,
  );

  if (tooLarge >= 0) {
    return { field: expenseField(tooLarge), message: AMOUNT_TOO_LARGE_MESSAGE };
  }

  if (depositAmount > totalAmount) {
    return { field: null, message: '예약금은 최종 결제 금액보다 클 수 없습니다.' };
  }

  if (sumExpenseRows(values.expenses) > totalAmount) {
    return { field: TOTAL_FIELD, message: '지출 합계는 최종 결제 금액보다 클 수 없습니다.' };
  }

  return null;
}

/** 입력값을 검사해 보낼 값을 만든다. 문제가 있으면 안내 문구(와 표시할 칸)를 돌려준다. */
function buildInput(values: FormValues): ReservationFieldsInput | FormError {
  const requiredError = validateRequired(values);

  if (requiredError) {
    return { field: null, message: requiredError };
  }

  const totalAmount = parseAmountText(values.totalText);
  const depositAmount = parseAmountText(values.depositText) ?? 0;

  if (totalAmount === null) {
    return { field: null, message: '최종 결제 금액을 입력해 주세요.' };
  }

  const amountError = validateAmounts(values, totalAmount, depositAmount);

  if (amountError) {
    return amountError;
  }

  return {
    assignees: values.assignees,
    babyGender: values.babyGender,
    babyName: values.babyName.trim(),
    conceptId: values.conceptId,
    confirmedOn: values.confirmedOn,
    customerName: values.customerName.trim(),
    customerPhone: values.customerPhone.replace(/\D/g, ''),
    depositAmount,
    // 행사 시간은 한국 시간으로 보낸다.
    eventAt: `${values.eventDate}T${values.eventTime}:00+09:00`,
    eventLocation: values.eventLocation.trim(),
    // 금액이 빈 줄은 빼고 보낸다. 지출이 없으면 []
    expenses: toExpenseInputs(values.expenses),
    extraComponents: toStringListValues(values.extraComponents),
    guestCount: Number(values.guestCountText),
    hasSnap: values.hasSnap,
    requests: values.requests.trim() || null,
    totalAmount,
  };
}

function getSubmitErrorMessage(error: unknown, kind: FormTarget['kind']): string {
  if (error instanceof AdminApiError && error.status === 409) {
    // 바로 예약의 409는 예약 번호가 계속 겹친 경우다(ADR-0028).
    if (kind === 'direct') {
      return '예약을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }

    return kind === 'edit'
      ? '완료되었거나 취소된 예약은 수정할 수 없습니다. 예약 상세를 확인해 주세요.'
      : '이미 예약이 만들어졌거나 예약할 수 없는 문의입니다. 문의 상세를 확인해 주세요.';
  }

  if (error instanceof AdminApiError && error.status === 404) {
    return '삭제되었거나 없는 문의입니다.';
  }

  if (error instanceof AdminApiError && error.status === 400) {
    return '입력한 내용을 다시 확인해 주세요. 삭제된 돌상 컨셉은 고를 수 없습니다.';
  }

  return '예약을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

/** 행사 날짜·시간 안내. 일정에서 고른 날이 문의 희망일과 다르면 희망 일시를 한 줄 더 보여 준다. */
function getEventHint(inquiry: InquiryDetail | null, eventDate?: string): ReactNode {
  const desiredAt = inquiry?.desiredReservationAt;

  if (!(eventDate && desiredAt) || toSeoulDateAndTime(desiredAt).date === eventDate) {
    return '한국 시간 기준입니다.';
  }

  return (
    <>
      한국 시간 기준입니다.
      <br />
      문의 희망 예약일시: {formatSeoulDateTime(desiredAt)}
    </>
  );
}

/** [취소]로 갈 곳: 수정은 예약 상세, 일정에서 왔으면 그날 모달, 그 밖에는 문의 상세 */
function getCancelHref(target: FormTarget): string {
  switch (target.kind) {
    case 'edit':
      return `${RESERVATIONS_PATH}/${target.reservation.code}`;
    case 'direct':
      return scheduleDayHref(target.eventDate);
    case 'create':
      return target.eventDate
        ? scheduleDayHref(target.eventDate)
        : `${INQUIRIES_PATH}/${target.inquiry.code}`;
  }
}

function getInitialFormValues(target: FormTarget): FormValues {
  switch (target.kind) {
    case 'edit':
      return getValuesFromReservation(target.reservation);
    case 'direct':
      return getDirectInitialValues(target.eventDate);
    case 'create':
      return getInitialValues(target.inquiry, target.eventDate);
  }
}

/** 문의에서 예약을 만들 때만 맨 위에 그 문의를 보여 준다. 수정·바로 예약에는 없다(ADR-0028). */
function InquiryRow({ inquiry }: { inquiry: InquiryDetail }) {
  const summary = getFirstLine(inquiry.content);

  return (
    <Link
      className={`group mb-8 flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--background)] px-4 py-3 text-sm transition hover:bg-[var(--brand-soft)] ${FOCUS_CLASS_NAME}`}
      href={`${INQUIRIES_PATH}/${inquiry.code}`}
    >
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="shrink-0 font-semibold text-[var(--muted)]">문의</span>
        <span className="shrink-0 font-mono text-[13px]" translate="no">
          {inquiry.code}
        </span>
        {inquiry.kakaoNickname ? (
          <span className="max-w-[40%] shrink-0 truncate">{inquiry.kakaoNickname}</span>
        ) : null}
        {summary ? <span className="truncate font-semibold">{summary}</span> : null}
      </span>
      <Icon
        className="size-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5"
        name="chevron-right"
      />
    </Link>
  );
}

/** 문의 내용 칸 안내. 바로 예약·수정에만 칸을 두고, 문의에서 만드는 예약은 null(칸 없음) */
function getInquiryContentHint(kind: FormTarget['kind']): string | null {
  if (kind === 'edit') {
    return '이 예약과 이어진 문의의 문의 내용이에요. 고치면 문의에도 그대로 반영돼요.';
  }

  return kind === 'direct' ? '처음 연락해 온 내용을 남겨 두고 싶을 때만 적어요.' : null;
}

/** 폼 종류에 맞게 저장한다. 바로 예약·수정은 문의 내용을 함께 보낸다(이어진 문의의 첫 기록, ADR-0028). */
function saveReservation(
  target: FormTarget,
  result: ReservationFieldsInput,
  values: FormValues,
): Promise<Reservation> {
  const inquiryContent = values.inquiryContent.trim() || null;

  if (target.kind === 'edit') {
    return updateReservation(target.reservation.code, { ...result, inquiryContent });
  }

  if (target.kind === 'direct') {
    return createDirectReservation({
      ...result,
      inquiryContent,
      kakaoNickname: values.kakaoNickname.trim() || null,
    });
  }

  return createReservation({ ...result, inquiryCode: target.inquiry.code });
}

function SectionTitle({ children }: { children: string }) {
  return <h3 className={FORM_SECTION_TITLE_CLASS_NAME}>{children}</h3>;
}

/** 업무 완료 예약을 고치는 중이면 그 예약(임시 수정, ADR-0029 결정 5). 아니면 null */
function getCompletedReservation(target: FormTarget): Reservation | null {
  return target.kind === 'edit' && target.reservation.status === 'completed'
    ? target.reservation
    : null;
}

/** 최종 결제 금액 안내. 업무 완료 예약은 자동으로 채우지 않아 안내가 없다(맨 위 경고 상자가 말한다). */
function getTotalHint(autoFillsTotal: boolean): string | null {
  return autoFillsTotal ? '돌상 컨셉 가격과 지출을 더해 채워집니다. 필요하면 고쳐 쓰세요.' : null;
}

/** 지출을 바꾼다. 예약중 예약은 지출 합계가 바뀐 만큼 최종 결제 금액을 더하고 뺀다(완료 예약은 그대로). */
function withExpenses(
  current: FormValues,
  expenses: ExpenseRow[],
  autoFillsTotal: boolean,
): FormValues {
  const totalText = autoFillsTotal
    ? shiftTotalText(current.totalText, sumExpenseRows(current.expenses), sumExpenseRows(expenses))
    : current.totalText;

  return { ...current, expenses, totalText };
}

/** 컨셉을 바꾸면 그 가격 + 지출 합계로 최종 결제 금액을 다시 채운다(완료 예약은 그대로). 필요하면 고쳐 쓴다. */
function withConcept(
  current: FormValues,
  conceptId: string,
  option: ConceptOption | undefined,
  autoFillsTotal: boolean,
): FormValues {
  if (!(option && autoFillsTotal)) {
    return { ...current, conceptId };
  }

  return {
    ...current,
    conceptId,
    totalText: conceptTotalText(option.price, sumExpenseRows(current.expenses)),
  };
}

/** 최종 결제 금액이 비어 있으면 컨셉 가격 + 지출 합계로 처음 채운다(예약중 예약만). */
function withInitialTotal(current: FormValues, price: number, autoFillsTotal: boolean): FormValues {
  if (!autoFillsTotal || current.totalText) {
    return current;
  }

  return { ...current, totalText: conceptTotalText(price, sumExpenseRows(current.expenses)) };
}

/** 문의에서 새 예약을 만들거나, 일정에서 바로 예약하거나, 예약(예약중·임시로 업무 완료)을 고친다. */
type FormTarget =
  /** eventDate: 일정 화면에서 고른 날 (YYYY-MM-DD). 있으면 저장·취소 뒤 일정의 그날 모달로 돌아간다. */
  | { kind: 'create'; inquiry: InquiryDetail; eventDate?: string }
  /** 일정에서 바로 예약(ADR-0028). 문의는 백엔드가 함께 만들고, 저장·취소 뒤 일정의 그날 모달로 간다. */
  | { kind: 'direct'; eventDate: string }
  | { kind: 'edit'; reservation: Reservation };

function ReservationForm({ target }: { target: FormTarget }) {
  const router = useRouter();
  const idPrefix = useId();
  const isEdit = target.kind === 'edit';
  const isDirect = target.kind === 'direct';
  const inquiryContentHint = getInquiryContentHint(target.kind);
  const fromScheduleDate = target.kind === 'edit' ? undefined : target.eventDate;
  const [values, setValues] = useState(() => getInitialFormValues(target));
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const id = (field: string) => `${idPrefix}-${field}`;
  const cancelHref = getCancelHref(target);
  const eventHint = getEventHint(
    target.kind === 'create' ? target.inquiry : null,
    fromScheduleDate,
  );
  const completedReservation = getCompletedReservation(target);
  const autoFillsTotal = completedReservation === null;
  const [invalidField, setInvalidField] = useState<string | null>(null);
  const totalAmount = parseAmountText(values.totalText);
  const depositAmount = parseAmountText(values.depositText) ?? 0;
  const expenseSum = sumExpenseRows(values.expenses);

  function update<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function updateExpenses(expenses: ExpenseRow[]) {
    setValues((current) => withExpenses(current, expenses, autoFillsTotal));
  }

  function clearInvalid(field: string) {
    setInvalidField((current) => (current === field ? null : current));
  }

  // 문의에서 고른 컨셉이 있으면 처음에 그 가격(+ 지출)을 최종 결제 금액으로 채운다.
  function handleOptionsLoaded(options: ConceptOption[]) {
    const selected = options.find((option) => option.id === values.conceptId);

    if (selected) {
      setValues((current) => withInitialTotal(current, selected.price, autoFillsTotal));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = buildInput(values);

    if ('message' in result) {
      setErrorMessage(result.message);
      setInvalidField(result.field);
      focusFormField(id, result.field);
      return;
    }

    setErrorMessage('');
    setInvalidField(null);
    setIsSubmitting(true);

    try {
      const reservation = await saveReservation(target, result, values);
      // 일정에서 왔으면 저장된 행사일의 그날 모달로 돌아간다(새 예약이 목록에 보이는 것이 저장 확인).
      router.push(
        fromScheduleDate
          ? scheduleDayHref(toSeoulDateAndTime(reservation.eventAt).date)
          : `${RESERVATIONS_PATH}/${reservation.code}`,
      );
    } catch (error) {
      setErrorMessage(getSubmitErrorMessage(error, target.kind));
      setIsSubmitting(false);
    }
  }

  return (
    <form
      aria-label={isEdit ? '예약 수정' : isDirect ? '돌잔치 예약 일정 등록' : '예약 확정'}
      className={HERO_CLASS_NAME}
      onSubmit={handleSubmit}
    >
      {target.kind === 'create' ? <InquiryRow inquiry={target.inquiry} /> : null}
      <CompletedEditNote reservation={completedReservation} />

      <fieldset className="flex flex-col gap-8" disabled={isSubmitting}>
        <legend className="sr-only">예약 정보</legend>

        <section className="flex flex-col gap-5">
          <SectionTitle>담당</SectionTitle>
          <FormField hint="한 명 또는 두 명 모두 고를 수 있습니다." label="담당자" required>
            <MultiChoiceButtons
              label="담당자"
              onChange={(assignees) => update('assignees', assignees)}
              options={RESERVATION_ASSIGNEES.map((assignee) => ({
                label: RESERVATION_ASSIGNEE_LABELS[assignee],
                value: assignee,
              }))}
              values={values.assignees}
            />
          </FormField>
        </section>

        <section className="flex flex-col gap-5">
          <SectionTitle>행사</SectionTitle>
          <FormField htmlFor={id('customer-name')} label="예약자 성함" required>
            <input
              className={`${INPUT_CLASS_NAME} sm:w-64`}
              id={id('customer-name')}
              maxLength={100}
              onChange={(event) => update('customerName', event.target.value)}
              required
              value={values.customerName}
            />
          </FormField>
          <FormField htmlFor={id('customer-phone')} label="예약자 연락처" required>
            <input
              autoComplete="off"
              className={`${INPUT_CLASS_NAME} tabular-nums sm:w-64`}
              id={id('customer-phone')}
              inputMode="tel"
              onChange={(event) => update('customerPhone', formatPhone(event.target.value))}
              placeholder="010-1234-5678"
              required
              type="tel"
              value={values.customerPhone}
            />
          </FormField>
          {isDirect ? (
            <FormField htmlFor={id('kakao-nickname')} label="카카오톡 닉네임">
              <input
                autoComplete="off"
                className={`${INPUT_CLASS_NAME} sm:w-64`}
                id={id('kakao-nickname')}
                maxLength={KAKAO_NICKNAME_MAX_LENGTH}
                onChange={(event) => update('kakaoNickname', event.target.value)}
                placeholder="고객의 카카오톡 닉네임"
                value={values.kakaoNickname}
              />
            </FormField>
          ) : null}
          <FormField hint={eventHint} htmlFor={id('event-date')} label="행사 날짜·시간" required>
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="행사 날짜"
                className={`${INPUT_CLASS_NAME} sm:w-48`}
                id={id('event-date')}
                onChange={(event) => update('eventDate', event.target.value)}
                required
                type="date"
                value={values.eventDate}
              />
              <input
                aria-label="행사 시간"
                className={`${INPUT_CLASS_NAME} sm:w-36`}
                onChange={(event) => update('eventTime', event.target.value)}
                required
                step={600}
                type="time"
                value={values.eventTime}
              />
            </div>
          </FormField>
          <FormField htmlFor={id('event-location')} label="행사 장소" required>
            <input
              className={INPUT_CLASS_NAME}
              id={id('event-location')}
              maxLength={200}
              onChange={(event) => update('eventLocation', event.target.value)}
              required
              value={values.eventLocation}
            />
          </FormField>
          <FormField htmlFor={id('guest-count')} label="참석 인원" required>
            <div className="relative sm:w-40">
              <input
                className={`${INPUT_CLASS_NAME} pr-10 text-right tabular-nums`}
                id={id('guest-count')}
                inputMode="numeric"
                onChange={(event) =>
                  update('guestCountText', event.target.value.replace(/\D/g, '').slice(0, 5))
                }
                required
                value={values.guestCountText}
              />
              <span className={INPUT_UNIT_CLASS_NAME}>명</span>
            </div>
          </FormField>
          {inquiryContentHint ? (
            <FormField hint={inquiryContentHint} htmlFor={id('inquiry-content')} label="문의 내용">
              <textarea
                className={`${INPUT_TEXTAREA_CLASS_NAME} min-h-28`}
                id={id('inquiry-content')}
                maxLength={INQUIRY_CONTENT_MAX_LENGTH}
                onChange={(event) => update('inquiryContent', event.target.value)}
                value={values.inquiryContent}
              />
            </FormField>
          ) : null}
        </section>

        <section className="flex flex-col gap-5">
          <SectionTitle>아기</SectionTitle>
          <FormField htmlFor={id('baby-name')} label="아기 이름" required>
            <input
              className={`${INPUT_CLASS_NAME} sm:w-64`}
              id={id('baby-name')}
              maxLength={100}
              onChange={(event) => update('babyName', event.target.value)}
              required
              value={values.babyName}
            />
          </FormField>
          <FormField label="아기 성별" required>
            <ChoiceButtons
              label="아기 성별"
              onChange={(gender) => update('babyGender', gender)}
              options={BABY_GENDERS.map((gender) => ({
                label: BABY_GENDER_LABELS[gender],
                value: gender,
              }))}
              value={values.babyGender}
            />
          </FormField>
        </section>

        <section className="flex flex-col gap-5">
          <SectionTitle>상품</SectionTitle>
          <FormField htmlFor={id('concept')} label="돌상 컨셉" required>
            <ConceptSelect
              current={isEdit ? target.reservation.concept : null}
              emptyLabel="돌상 컨셉을 골라 주세요"
              id={id('concept')}
              onChange={(conceptId, option) =>
                setValues((current) => withConcept(current, conceptId, option, autoFillsTotal))
              }
              onOptionsLoaded={handleOptionsLoaded}
              value={values.conceptId}
            />
          </FormField>
          <FormField label="스냅 촬영" required>
            <ChoiceButtons
              label="스냅 촬영"
              onChange={(hasSnap) => update('hasSnap', hasSnap)}
              options={[
                { label: '포함', value: true },
                { label: '미포함', value: false },
              ]}
              value={values.hasSnap}
            />
          </FormField>
          <ExtraComponentsField
            inputId={id('extra-components')}
            items={values.extraComponents}
            onChange={(items) => update('extraComponents', items)}
          />
          <FormField htmlFor={id('requests')} label="추가 요청 사항">
            <textarea
              className={`${INPUT_TEXTAREA_CLASS_NAME} min-h-28`}
              id={id('requests')}
              maxLength={RESERVATION_REQUESTS_MAX_LENGTH}
              onChange={(event) => update('requests', event.target.value)}
              value={values.requests}
            />
          </FormField>
          <ExpenseField
            idFor={id}
            invalidField={invalidField}
            onChange={updateExpenses}
            onEditAmount={(index) => clearInvalid(expenseField(index))}
            rows={values.expenses}
          />
        </section>

        <section className="flex flex-col gap-5">
          <SectionTitle>금액</SectionTitle>
          <FormField
            hint={getTotalHint(autoFillsTotal)}
            htmlFor={id(TOTAL_FIELD)}
            label="최종 결제 금액"
            required
          >
            <AmountInput
              id={id(TOTAL_FIELD)}
              invalid={invalidField === TOTAL_FIELD}
              onChange={(text) => {
                clearInvalid(TOTAL_FIELD);
                update('totalText', text);
              }}
              value={values.totalText}
            />
          </FormField>
          <FormField htmlFor={id('deposit')} label="예약금" required>
            <AmountInput
              id={id('deposit')}
              onChange={(text) => update('depositText', text)}
              value={values.depositText}
            />
          </FormField>
          <FormField label="잔금">
            <p className="flex h-11 items-center px-3.5 text-[15px] font-bold tabular-nums sm:w-56 sm:justify-end">
              {totalAmount === null ? '-' : formatWon(totalAmount - depositAmount)}
            </p>
          </FormField>
          <IncomeField incomeAmount={getIncomeAmount(values.totalText, expenseSum)} />
          <FormField htmlFor={id('confirmed-on')} label="예약 확정 날짜" required>
            <input
              className={`${INPUT_CLASS_NAME} sm:w-48`}
              id={id('confirmed-on')}
              onChange={(event) => update('confirmedOn', event.target.value)}
              required
              type="date"
              value={values.confirmedOn}
            />
          </FormField>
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
            {isSubmitting ? '저장 중...' : isEdit ? '저장' : '예약 확정'}
          </button>
        </div>
      </footer>
    </form>
  );
}

type ChoiceButtonsProps<T extends string | boolean> = {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
};

// 둘 이상 중 하나를 반드시 고르는 칩 묶음 (흰 카드 안). 선택은 풀 수 없다.
function ChoiceButtons<T extends string | boolean>({
  label,
  options,
  value,
  onChange,
}: ChoiceButtonsProps<T>) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const isSelected = option.value === value;

        return (
          <button
            aria-pressed={isSelected}
            className={chipClassName(isSelected, 'card')}
            key={String(option.value)}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}

// 여러 개를 고르는 칩 묶음 (흰 카드 안). 누르면 켜고 끈다. 고른 값은 options 순서로 둔다.
function MultiChoiceButtons<T extends string>({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: { label: string; value: T }[];
  values: T[];
  onChange: (values: T[]) => void;
}) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const isSelected = values.includes(option.value);

        return (
          <button
            aria-pressed={isSelected}
            className={chipClassName(isSelected, 'card')}
            key={option.value}
            onClick={() =>
              onChange(
                options
                  .map((item) => item.value)
                  .filter((value) =>
                    value === option.value ? !isSelected : values.includes(value),
                  ),
              )
            }
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}

/** 금액이 잘못된 칸의 빨간 테두리 */
const INVALID_INPUT_CLASS_NAME = 'aria-[invalid=true]:border-[var(--error)]';

function AmountInput({
  id,
  value,
  onChange,
  required = true,
  placeholder = '0',
  ariaLabel,
  invalid = false,
}: {
  id: string;
  value: string;
  onChange: (text: string) => void;
  required?: boolean;
  placeholder?: string;
  /** 화면에 보이는 라벨이 없을 때(지출 줄) */
  ariaLabel?: string;
  invalid?: boolean;
}) {
  return (
    <div className="relative sm:w-56">
      <input
        aria-invalid={invalid ? true : undefined}
        aria-label={ariaLabel}
        className={`${INPUT_CLASS_NAME} ${INVALID_INPUT_CLASS_NAME} pr-10 text-right tabular-nums`}
        id={id}
        inputMode="numeric"
        onChange={(event) => onChange(toAmountText(event.target.value))}
        placeholder={placeholder}
        required={required}
        value={value}
      />
      <span className={INPUT_UNIT_CLASS_NAME}>원</span>
    </div>
  );
}

const EXPENSE_HINT =
  '고객 추가 요청으로 밖에 내는 돈입니다. 최종 결제 금액에 포함하고 매출에서는 뺍니다.';
// 줄 한 칸: 항목 셀렉트 / 금액 / 삭제. 375px에서도 한 줄(디자인 명세 2-2)
const EXPENSE_ROW_CLASS_NAME =
  'grid grid-cols-[7rem_minmax(0,1fr)_2rem] items-center gap-2 sm:grid-cols-[9rem_14rem_2rem]';

type ExpenseFieldProps = {
  rows: ExpenseRow[];
  idFor: (field: string) => string;
  invalidField: string | null;
  onChange: (rows: ExpenseRow[]) => void;
  /** 금액을 고치기 시작하거나 줄을 지우면 그 줄(순서)의 빨간 테두리를 지운다 */
  onEditAmount: (index: number) => void;
};

/**
 * 지출 칸(ADR-0029, 디자인 명세 2절). 한 줄 = 항목 + 금액 + 삭제, [지출 추가]와 지출 합계.
 * 줄을 더하면 새 줄 금액으로, 지우면 다음 줄 금액(없으면 [지출 추가])으로 포커스를 옮긴다.
 */
function ExpenseField({ rows, idFor, invalidField, onChange, onEditAmount }: ExpenseFieldProps) {
  const addId = idFor('expense-add');
  const amountId = (index: number) => idFor(expenseField(index));
  const isFull = rows.length >= RESERVATION_EXPENSES_MAX_COUNT;

  // 바뀐 줄이 화면에 그려진 뒤 포커스를 옮긴다.
  function changeAndFocus(next: ExpenseRow[], focusId: string) {
    flushSync(() => onChange(next));
    document.getElementById(focusId)?.focus();
  }

  function updateRow(key: string, patch: Partial<ExpenseRow>) {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addRow() {
    changeAndFocus([...rows, createExpenseRow()], amountId(rows.length));
  }

  // 지우면 다음 줄이 그 자리(같은 순서)로 올라온다.
  function removeRow(index: number) {
    onEditAmount(index);
    changeAndFocus(
      rows.filter((_, position) => position !== index),
      index + 1 < rows.length ? amountId(index) : addId,
    );
  }

  return (
    <FormField
      hint={
        isFull
          ? `지출은 ${RESERVATION_EXPENSES_MAX_COUNT}줄까지 넣을 수 있습니다. ${EXPENSE_HINT}`
          : EXPENSE_HINT
      }
      htmlFor={rows.length > 0 ? amountId(0) : addId}
      label="지출"
    >
      {rows.length > 0 ? (
        <ul aria-label="지출 목록" className="flex flex-col gap-2">
          {rows.map((row, index) => (
            <li className={EXPENSE_ROW_CLASS_NAME} key={row.key}>
              <ExpenseCategorySelect
                label={`지출 항목 ${index + 1}`}
                onChange={(category) => updateRow(row.key, { category })}
                value={row.category}
              />
              <AmountInput
                ariaLabel={`지출 금액 ${index + 1}`}
                id={amountId(index)}
                invalid={invalidField === expenseField(index)}
                onChange={(amountText) => {
                  onEditAmount(index);
                  updateRow(row.key, { amountText });
                }}
                placeholder="금액"
                required={false}
                value={row.amountText}
              />
              <button
                aria-label={`지출 ${index + 1} 삭제`}
                className={ICON_BUTTON_CLASS_NAME}
                onClick={() => removeRow(index)}
                type="button"
              >
                <Icon className="size-4" name="x" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-center justify-between gap-3 pr-10 sm:w-[calc(25rem+16px)]">
        <button
          className={SMALL_BUTTON_CLASS_NAME}
          disabled={isFull}
          id={addId}
          onClick={addRow}
          type="button"
        >
          <Icon className="size-3.5" name="plus" />
          지출 추가
        </button>
        <p className="flex items-baseline gap-2 whitespace-nowrap">
          <span className="text-[13px] font-semibold text-[var(--muted)]">지출 합계</span>
          <span className="text-[15px] font-bold tabular-nums">
            {formatWon(sumExpenseRows(rows))}
          </span>
        </p>
      </div>
    </FormField>
  );
}

/** 지출 항목 셀렉트. 돌상 컨셉 셀렉트와 같은 모양 */
function ExpenseCategorySelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ExpenseCategory;
  onChange: (category: ExpenseCategory) => void;
}) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        className={`${INPUT_CLASS_NAME} cursor-pointer appearance-none pr-9`}
        onChange={(event) => onChange(event.target.value as ExpenseCategory)}
        value={value}
      >
        {EXPENSE_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {EXPENSE_CATEGORY_LABELS[category]}
          </option>
        ))}
      </select>
      <Icon
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-[var(--muted)]"
        name="chevron-down"
      />
    </div>
  );
}

/** −20,000원처럼 음수도 빼기 기호로 */
function formatSignedWon(amount: number): string {
  return amount < 0 ? `−${formatWon(-amount)}` : formatWon(amount);
}

/** 수입(읽기 전용) = 최종 결제 금액 − 지출 합계. 잔금과 같은 모양 */
function IncomeField({ incomeAmount }: { incomeAmount: number | null }) {
  const isNegative = incomeAmount !== null && incomeAmount < 0;

  return (
    <FormField
      hint={
        isNegative ? (
          <span className="text-[var(--error)]">지출 합계가 최종 결제 금액보다 큽니다.</span>
        ) : (
          '최종 결제 금액에서 지출을 뺀 금액입니다. 매출은 이 금액으로 잡힙니다.'
        )
      }
      label="수입"
    >
      <p
        className={`flex h-11 items-center px-3.5 text-[15px] font-bold tabular-nums sm:w-56 sm:justify-end ${isNegative ? 'text-[var(--error)]' : ''}`}
      >
        {incomeAmount === null ? '-' : formatSignedWon(incomeAmount)}
      </p>
    </FormField>
  );
}

/** 업무 완료 예약을 고칠 때 폼 맨 위 경고 상자(임시 수정, ADR-0029 결정 5). 아니면(null) 없음 */
/**
 * 추가 요청 구성품 칸. 지금은 숨긴다(SHOW_RESERVATION_EXTRA_COMPONENTS).
 * 숨겨도 폼 값은 그대로 들고 있다가 저장하므로 저장된 구성품은 바뀌지 않는다.
 */
function ExtraComponentsField({
  inputId,
  items,
  onChange,
}: {
  inputId: string;
  items: StringListItem[];
  onChange: (items: StringListItem[]) => void;
}) {
  if (!SHOW_RESERVATION_EXTRA_COMPONENTS) {
    return null;
  }

  return (
    <FormField
      hint="입력하고 추가를 누르거나 Enter를 치면 목록에 더해집니다."
      htmlFor={inputId}
      label="추가 요청 구성품"
    >
      <StringListInput
        inputId={inputId}
        items={items}
        listLabel="추가 요청 구성품"
        maxCount={EXTRA_COMPONENTS_MAX_COUNT}
        maxLength={EXTRA_COMPONENT_MAX_LENGTH}
        onChange={onChange}
        placeholder="예: 풍선 장식"
      />
    </FormField>
  );
}

function CompletedEditNote({ reservation }: { reservation: Reservation | null }) {
  if (!reservation) {
    return null;
  }

  const month = formatCompletedMonth(reservation.completedAt) ?? '완료한 달';

  return (
    <p className="mb-8 rounded-[14px] bg-[var(--warning-soft)] px-4 py-3 text-sm" role="note">
      <strong className="font-bold text-[var(--warning)]">업무 완료한 예약입니다</strong>
      <span className="text-[var(--foreground)]/80">
        {' · '}고치면 {month} 매출이 바뀝니다. 지출을 바꿔도 최종 결제 금액은 자동으로 바뀌지
        않습니다.
      </span>
    </p>
  );
}

/** 이미 예약이 있거나 고칠 수 없을 때 안내 카드 + 예약 보기 링크 */
function ReservationNotice({ text, reservationCode }: { text: string; reservationCode: string }) {
  return (
    <Notice
      text={
        <>
          {text}{' '}
          <Link
            className={`rounded-sm font-semibold text-[var(--brand)] underline underline-offset-2 hover:text-[var(--brand-hover)] ${FOCUS_CLASS_NAME}`}
            href={`${RESERVATIONS_PATH}/${reservationCode}`}
          >
            예약 보기
          </Link>
        </>
      }
    />
  );
}

/**
 * 문의를 불러와 예약 폼을 연다. 이미 예약된 문의면 그 예약으로 안내한다.
 * eventDate는 일정 화면에서 고른 날(YYYY-MM-DD)로, 있으면 행사 날짜를 그날로 채운다.
 */
export function ChoidolsangReservationCreate({
  inquiryCode,
  eventDate,
}: {
  inquiryCode: string;
  eventDate?: string;
}) {
  return (
    <DataLoader load={getEditableInquiry} loadKey={inquiryCode} noun="문의">
      {(inquiry) =>
        inquiry.reservationCode ? (
          <ReservationNotice
            reservationCode={inquiry.reservationCode}
            text="이미 예약이 만들어진 문의입니다."
          />
        ) : (
          <ReservationForm target={{ eventDate, inquiry, kind: 'create' }} />
        )
      }
    </DataLoader>
  );
}

/** 일정에서 바로 예약하는 폼(ADR-0028). eventDate는 일정에서 고른 날(YYYY-MM-DD)이다. */
export function ChoidolsangDirectReservationCreate({ eventDate }: { eventDate: string }) {
  return <ReservationForm target={{ eventDate, kind: 'direct' }} />;
}

/**
 * 예약을 불러와 수정 폼을 연다. 고칠 수 없는 예약이면 안내한다.
 * 고칠 수 있는지는 백엔드가 정한 isEditable을 따른다(지금 예약중, 임시로 업무 완료 포함).
 */
export function ChoidolsangReservationEdit({ code }: { code: string }) {
  return (
    <DataLoader load={getReservation} loadKey={code} noun="예약">
      {(reservation) =>
        reservation.isEditable ? (
          <ReservationForm target={{ kind: 'edit', reservation }} />
        ) : (
          <ReservationNotice
            reservationCode={reservation.code}
            text="완료되었거나 취소된 예약은 수정할 수 없습니다."
          />
        )
      }
    </DataLoader>
  );
}
