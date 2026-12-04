'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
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
  getFirstLine,
  getInquiry,
  getSeoulToday,
  INQUIRY_CONTENT_MAX_LENGTH,
  type InquiryDetail,
  KAKAO_NICKNAME_MAX_LENGTH,
  toSeoulDateAndTime,
} from '@/lib/choidolsang-inquiries-api';
import {
  BABY_GENDER_LABELS,
  BABY_GENDERS,
  type BabyGender,
  createDirectReservation,
  createReservation,
  DEFAULT_DEPOSIT_AMOUNT,
  EXTRA_COMPONENT_MAX_LENGTH,
  EXTRA_COMPONENTS_MAX_COUNT,
  getReservation,
  RESERVATION_AMOUNT_MAX,
  RESERVATION_ASSIGNEE_LABELS,
  RESERVATION_ASSIGNEES,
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
  INPUT_CLASS_NAME,
  INPUT_TEXTAREA_CLASS_NAME,
  INPUT_UNIT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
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

/** 입력값을 검사해 보낼 값을 만든다. 문제가 있으면 안내 문구를 돌려준다. */
function buildInput(values: FormValues): ReservationFieldsInput | string {
  const requiredError = validateRequired(values);

  if (requiredError) {
    return requiredError;
  }

  const totalAmount = parseAmountText(values.totalText);
  const depositAmount = parseAmountText(values.depositText) ?? 0;

  if (totalAmount === null) {
    return '최종 결제 금액을 입력해 주세요.';
  }

  if (totalAmount > RESERVATION_AMOUNT_MAX || depositAmount > RESERVATION_AMOUNT_MAX) {
    return `금액은 ${formatWon(RESERVATION_AMOUNT_MAX)} 이하로 입력해 주세요.`;
  }

  if (depositAmount > totalAmount) {
    return '예약금은 최종 결제 금액보다 클 수 없습니다.';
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

/** 문의에서 새 예약을 만들거나, 일정에서 바로 예약하거나, 예약중인 예약을 고친다. */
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
  const totalAmount = parseAmountText(values.totalText);
  const depositAmount = parseAmountText(values.depositText) ?? 0;

  function update<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  // 문의에서 고른 컨셉이 있으면 처음에 그 가격을 최종 결제 금액으로 채운다.
  function handleOptionsLoaded(options: ConceptOption[]) {
    const selected = options.find((option) => option.id === values.conceptId);

    if (selected) {
      setValues((current) =>
        current.totalText
          ? current
          : { ...current, totalText: toAmountText(String(selected.price)) },
      );
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = buildInput(values);

    if (typeof result === 'string') {
      setErrorMessage(result);
      return;
    }

    setErrorMessage('');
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
              onChange={(conceptId, option) => {
                update('conceptId', conceptId);

                // 컨셉을 바꾸면 그 가격으로 최종 결제 금액을 다시 채운다. 필요하면 고쳐 쓴다.
                if (option) {
                  update('totalText', toAmountText(String(option.price)));
                }
              }}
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
          <FormField
            hint="입력하고 추가를 누르거나 Enter를 치면 목록에 더해집니다."
            htmlFor={id('extra-components')}
            label="추가 요청 구성품"
          >
            <StringListInput
              inputId={id('extra-components')}
              items={values.extraComponents}
              listLabel="추가 요청 구성품"
              maxCount={EXTRA_COMPONENTS_MAX_COUNT}
              maxLength={EXTRA_COMPONENT_MAX_LENGTH}
              onChange={(items) => update('extraComponents', items)}
              placeholder="예: 풍선 장식"
            />
          </FormField>
          <FormField htmlFor={id('requests')} label="추가 요청 사항">
            <textarea
              className={`${INPUT_TEXTAREA_CLASS_NAME} min-h-28`}
              id={id('requests')}
              maxLength={RESERVATION_REQUESTS_MAX_LENGTH}
              onChange={(event) => update('requests', event.target.value)}
              value={values.requests}
            />
          </FormField>
        </section>

        <section className="flex flex-col gap-5">
          <SectionTitle>금액</SectionTitle>
          <FormField
            hint="돌상 컨셉을 고르면 그 가격으로 채워집니다."
            htmlFor={id('total')}
            label="최종 결제 금액"
            required
          >
            <AmountInput
              id={id('total')}
              onChange={(text) => update('totalText', text)}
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

function AmountInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <div className="relative sm:w-56">
      <input
        className={`${INPUT_CLASS_NAME} pr-10 text-right tabular-nums`}
        id={id}
        inputMode="numeric"
        onChange={(event) => onChange(toAmountText(event.target.value))}
        placeholder="0"
        required
        value={value}
      />
      <span className={INPUT_UNIT_CLASS_NAME}>원</span>
    </div>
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
    <DataLoader load={getInquiry} loadKey={inquiryCode} noun="문의">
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

/** 예약을 불러와 수정 폼을 연다. 예약중이 아니면 수정할 수 없다고 안내한다. */
export function ChoidolsangReservationEdit({ code }: { code: string }) {
  return (
    <DataLoader load={getReservation} loadKey={code} noun="예약">
      {(reservation) =>
        reservation.status === 'reserved' ? (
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
