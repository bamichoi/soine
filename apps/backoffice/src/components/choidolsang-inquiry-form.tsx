'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { ConceptSelect } from '@/components/concept-select';
import { DataLoader } from '@/components/data-loader';
import { FormField } from '@/components/form-field';
import { RejectionCategoryPicker } from '@/components/rejection-category-picker';
import { AdminApiError } from '@/lib/admin-auth-api';
import {
  CREATABLE_INQUIRY_STATUSES,
  type CreateInquiryInput,
  createInquiry,
  getEditableInquiry,
  getSeoulToday,
  INQUIRY_CONTENT_MAX_LENGTH,
  INQUIRY_SHORT_TEXT_MAX_LENGTH,
  INQUIRY_STATUS_LABELS,
  type InquiryDetail,
  type InquiryStatus,
  KAKAO_NICKNAME_MAX_LENGTH,
  REJECTION_REASON_MAX_LENGTH,
  toSeoulDateAndTime,
  type UpdateInquiryInput,
  updateInquiry,
} from '@/lib/choidolsang-inquiries-api';
import {
  type ScheduleCustomerType,
  scheduleDayHref,
  toDesiredReservationAt,
} from '@/lib/choidolsang-schedule-links';
import type { RejectionCategory } from '@/lib/rejection-category';
import {
  chipClassName,
  ERROR_BOX_CLASS_NAME,
  HERO_CLASS_NAME,
  INPUT_CLASS_NAME,
  INPUT_TEXTAREA_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
} from '@/lib/ui';

const LIST_PATH = '/choidolsang/inquiries';

type FormValues = {
  inquiredOn: string;
  kakaoNickname: string;
  content: string;
  reservationDate: string;
  reservationTime: string;
  location: string;
  desiredConceptId: string;
  status: InquiryStatus;
  rejectionCategory: RejectionCategory | null;
  rejectionReason: string;
};

/**
 * 입력값을 검사해 보낼 값을 만든다. 문제가 있으면 안내 문구를 돌려준다.
 * 카카오톡 닉네임·문의 내용·거절 사유 글은 선택이고, 거절이면 사유 종류만 필수다(ADR-0028).
 * fromSchedule이면 희망 예약 날짜만 있고 시간이 비어도 막지 않는다(Q-5).
 */
function buildCreateInput(values: FormValues, fromSchedule: boolean): CreateInquiryInput | string {
  const desiredReservationAt = toDesiredReservationAt(
    values.reservationDate,
    values.reservationTime,
    fromSchedule,
  );

  if (desiredReservationAt === 'invalid') {
    return fromSchedule
      ? '희망 예약 시간만 입력할 수는 없습니다. 날짜도 함께 입력해 주세요.'
      : '희망 예약은 날짜와 시간을 함께 입력하거나 둘 다 비워 주세요.';
  }

  const isRejected = values.status === 'rejected';

  if (isRejected && !values.rejectionCategory) {
    return '거절 사유 종류를 골라 주세요.';
  }

  return {
    content: values.content.trim() || null,
    desiredConceptId: values.desiredConceptId || null,
    desiredReservationAt,
    inquiredOn: values.inquiredOn,
    kakaoNickname: values.kakaoNickname.trim() || null,
    location: values.location.trim() || null,
    rejectionCategory: isRejected ? values.rejectionCategory : null,
    rejectionReason: isRejected ? values.rejectionReason.trim() || null : null,
    status: values.status,
  };
}

function toUpdateInput(input: CreateInquiryInput, isRejected: boolean): UpdateInquiryInput {
  const fields = {
    desiredConceptId: input.desiredConceptId,
    desiredReservationAt: input.desiredReservationAt,
    kakaoNickname: input.kakaoNickname,
    location: input.location,
  };

  // 거절된 문의는 사유 종류와 글을 함께 보낸다(서버가 둘을 같이 받는다). 글을 비우면 null로 지운다.
  return isRejected && input.rejectionCategory
    ? {
        ...fields,
        rejectionCategory: input.rejectionCategory,
        rejectionReason: input.rejectionReason,
      }
    : fields;
}

function getSubmitErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError && error.status === 400) {
    return '입력한 내용을 다시 확인해 주세요.';
  }

  if (error instanceof AdminApiError && error.status === 409) {
    return '그사이 문의 상태가 바뀌었습니다. 새로고침 후 다시 수정해 주세요.';
  }

  if (error instanceof AdminApiError && error.status === 404) {
    return '삭제되었거나 없는 문의입니다.';
  }

  return '문의를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

/**
 * 폼의 취소 주소와 저장 뒤 상세 주소에 붙일 값(목록에서 넘어온 검색·정렬 조건).
 * 일정에서 고객을 남길 때는 이 값을 쓰지 않는다(취소·저장 뒤 일정의 그날 창으로 간다).
 */
function getFormLinks(
  searchParams: URLSearchParams,
  editCode: string | null,
): { cancelHref: string; detailSuffix: string } {
  const listQuery = searchParams.toString();
  const querySuffix = listQuery ? `?${listQuery}` : '';

  return {
    cancelHref:
      editCode !== null ? `${LIST_PATH}/${editCode}${querySuffix}` : `${LIST_PATH}${querySuffix}`,
    detailSuffix: querySuffix,
  };
}

/**
 * 폼 처음 값. 수정이면 저장된 값, 일정에서 왔으면 상태는 고른 종류,
 * 희망 예약은 고른 날짜만(시간은 빈칸, Q-5). 거절 사유는 거절된 문의가 아니면 빈 값.
 */
function getInitialValues(
  inquiry: InquiryDetail | undefined,
  schedule: ScheduleCustomerEntry | undefined,
): FormValues {
  const reservation = inquiry?.desiredReservationAt
    ? toSeoulDateAndTime(inquiry.desiredReservationAt)
    : { date: schedule?.date ?? '', time: '' };

  return {
    content: inquiry?.content ?? '',
    desiredConceptId: inquiry?.desiredConcept?.id ?? '',
    inquiredOn: inquiry?.inquiredOn ?? getSeoulToday(),
    kakaoNickname: inquiry?.kakaoNickname ?? '',
    location: inquiry?.location ?? '',
    rejectionCategory: inquiry?.rejectionCategory ?? null,
    rejectionReason: inquiry?.rejectionReason ?? '',
    reservationDate: reservation.date,
    reservationTime: reservation.time,
    status: inquiry?.status ?? schedule?.type ?? 'pending',
  };
}

/** 폼 이름, 희망 예약일시 안내, 취소 주소, 저장 뒤 갈 주소 */
function getFormSetup(
  searchParams: URLSearchParams,
  inquiry: InquiryDetail | undefined,
  schedule: ScheduleCustomerEntry | undefined,
) {
  if (schedule) {
    return {
      ariaLabel: '고객 등록',
      cancelHref: scheduleDayHref(schedule.date),
      reservationHint: '시간은 알면 입력해 주세요. 한국 시간 기준입니다.',
      // 일정에서 남긴 고객은 달력에 보이지 않으므로 그날 창에 저장 확인 한 줄을 띄운다(Q-4).
      savedHref: () => scheduleDayHref(schedule.date, schedule.type),
    };
  }

  const links = getFormLinks(searchParams, inquiry?.code ?? null);

  return {
    ariaLabel: inquiry ? '문의 수정' : '문의 추가',
    cancelHref: links.cancelHref,
    reservationHint: '날짜와 시간을 함께 입력해 주세요. 한국 시간 기준입니다.',
    savedHref: (code: string) => `${LIST_PATH}/${code}${links.detailSuffix}`,
  };
}

type RejectionFieldsProps = {
  category: RejectionCategory | null;
  onCategoryChange: (value: RejectionCategory) => void;
  reason: string;
  onReasonChange: (value: string) => void;
  reasonId: string;
};

/** 거절일 때만 보이는 칸: 거절 사유 종류(필수 칩)와 거절 사유 글(선택, ADR-0028) */
function RejectionFields({
  category,
  onCategoryChange,
  reason,
  onReasonChange,
  reasonId,
}: RejectionFieldsProps) {
  return (
    <>
      <FormField label="거절 사유 종류" required>
        <RejectionCategoryPicker onChange={onCategoryChange} value={category} />
      </FormField>
      <FormField
        hint={`${reason.length.toLocaleString()} / ${REJECTION_REASON_MAX_LENGTH.toLocaleString()}자`}
        htmlFor={reasonId}
        label="거절 사유"
      >
        <textarea
          className={`${INPUT_TEXTAREA_CLASS_NAME} min-h-28`}
          id={reasonId}
          maxLength={REJECTION_REASON_MAX_LENGTH}
          onChange={(event) => onReasonChange(event.target.value)}
          placeholder="거절 사유를 입력해 주세요."
          value={reason}
        />
      </FormField>
    </>
  );
}

/** 일정 날짜 창에서 고객을 남길 때(ADR-0028): 상태를 고정하고 고른 날을 희망 예약 날짜로 채운다. */
export type ScheduleCustomerEntry = { type: ScheduleCustomerType; date: string };

type ChoidolsangInquiryFormProps = {
  /** 있으면 수정 폼. 상태는 고칠 수 없고, 거절된 문의만 거절 사유 종류와 글을 고친다. */
  inquiry?: InquiryDetail;
  /** 있으면 일정에서 고객을 남기는 폼. 상태 칸이 없고 저장·취소 뒤 일정의 그날 창으로 간다. */
  schedule?: ScheduleCustomerEntry;
};

export function ChoidolsangInquiryForm({ inquiry, schedule }: ChoidolsangInquiryFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEdit = inquiry !== undefined;
  const setup = getFormSetup(searchParams, inquiry, schedule);
  const [initial] = useState(() => getInitialValues(inquiry, schedule));
  const idPrefix = useId();
  const [inquiredOn, setInquiredOn] = useState(initial.inquiredOn);
  const [kakaoNickname, setKakaoNickname] = useState(initial.kakaoNickname);
  const [content, setContent] = useState(initial.content);
  const [reservationDate, setReservationDate] = useState(initial.reservationDate);
  const [reservationTime, setReservationTime] = useState(initial.reservationTime);
  const [location, setLocation] = useState(initial.location);
  const [desiredConceptId, setDesiredConceptId] = useState(initial.desiredConceptId);
  const [status, setStatus] = useState<InquiryStatus>(initial.status);
  const [rejectionCategory, setRejectionCategory] = useState(initial.rejectionCategory);
  const [rejectionReason, setRejectionReason] = useState(initial.rejectionReason);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = buildCreateInput(
      {
        content,
        desiredConceptId,
        inquiredOn,
        kakaoNickname,
        location,
        rejectionCategory,
        rejectionReason,
        reservationDate,
        reservationTime,
        status,
      },
      schedule !== undefined,
    );

    if (typeof result === 'string') {
      setErrorMessage(result);
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const saved = isEdit
        ? await updateInquiry(inquiry.code, toUpdateInput(result, status === 'rejected'))
        : await createInquiry(result);
      router.push(setup.savedHref(saved.code));
    } catch (error) {
      setErrorMessage(getSubmitErrorMessage(error));
      setIsSubmitting(false);
    }
  }

  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <form aria-label={setup.ariaLabel} className={HERO_CLASS_NAME} onSubmit={handleSubmit}>
      <fieldset className="flex flex-col gap-5" disabled={isSubmitting}>
        <legend className="sr-only">문의 정보</legend>

        {/* 수정할 때 문의 날짜·내용은 상세의 문의 내용 로그에서 기록별로 고친다. */}
        {isEdit ? null : (
          <FormField htmlFor={id('inquired-on')} label="문의 날짜" required>
            <input
              className={`${INPUT_CLASS_NAME} sm:w-48`}
              id={id('inquired-on')}
              onChange={(event) => setInquiredOn(event.target.value)}
              required
              type="date"
              value={inquiredOn}
            />
          </FormField>
        )}

        <FormField htmlFor={id('kakao-nickname')} label="카카오톡 닉네임">
          <input
            autoComplete="off"
            className={`${INPUT_CLASS_NAME} sm:w-72`}
            id={id('kakao-nickname')}
            maxLength={KAKAO_NICKNAME_MAX_LENGTH}
            onChange={(event) => setKakaoNickname(event.target.value)}
            placeholder="고객의 카카오톡 닉네임"
            value={kakaoNickname}
          />
        </FormField>

        {isEdit ? null : (
          <FormField
            hint={`${content.length.toLocaleString()} / ${INQUIRY_CONTENT_MAX_LENGTH.toLocaleString()}자`}
            htmlFor={id('content')}
            label="문의 내용"
          >
            <textarea
              className={`${INPUT_TEXTAREA_CLASS_NAME} min-h-40`}
              id={id('content')}
              maxLength={INQUIRY_CONTENT_MAX_LENGTH}
              onChange={(event) => setContent(event.target.value)}
              placeholder="고객이 남긴 문의 내용을 입력해 주세요."
              value={content}
            />
          </FormField>
        )}

        <FormField
          hint={setup.reservationHint}
          htmlFor={id('reservation-date')}
          label="희망 예약일시"
        >
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="희망 예약 날짜"
              className={`${INPUT_CLASS_NAME} sm:w-48`}
              id={id('reservation-date')}
              onChange={(event) => setReservationDate(event.target.value)}
              type="date"
              value={reservationDate}
            />
            <input
              aria-label="희망 예약 시간"
              className={`${INPUT_CLASS_NAME} sm:w-36`}
              onChange={(event) => setReservationTime(event.target.value)}
              step={600}
              type="time"
              value={reservationTime}
            />
          </div>
        </FormField>

        <FormField htmlFor={id('location')} label="장소">
          <input
            className={INPUT_CLASS_NAME}
            id={id('location')}
            maxLength={INQUIRY_SHORT_TEXT_MAX_LENGTH}
            onChange={(event) => setLocation(event.target.value)}
            value={location}
          />
        </FormField>

        <FormField htmlFor={id('desired-concept')} label="희망 돌상 컨셉">
          <ConceptSelect
            current={inquiry?.desiredConcept ?? null}
            id={id('desired-concept')}
            onChange={setDesiredConceptId}
            value={desiredConceptId}
          />
        </FormField>

        {/* 수정과 일정에서 남길 때는 상태를 고르지 않는다(일정은 종류로 정해진다). */}
        {isEdit || schedule ? null : (
          <FormField label="상태" required>
            {/* 여러 개 중 하나를 반드시 고른다 (흰 카드 안 칩). */}
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">상태</legend>
              {CREATABLE_INQUIRY_STATUSES.map((value) => (
                <button
                  aria-pressed={status === value}
                  className={chipClassName(status === value, 'card')}
                  key={value}
                  onClick={() => setStatus(value)}
                  type="button"
                >
                  {INQUIRY_STATUS_LABELS[value]}
                </button>
              ))}
            </fieldset>
          </FormField>
        )}

        {status === 'rejected' ? (
          <RejectionFields
            category={rejectionCategory}
            onCategoryChange={setRejectionCategory}
            onReasonChange={setRejectionReason}
            reason={rejectionReason}
            reasonId={id('rejection-reason')}
          />
        ) : null}
      </fieldset>

      <footer className="mt-8 flex flex-col gap-3">
        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Link className={SECONDARY_BUTTON_CLASS_NAME} href={setup.cancelHref}>
            취소
          </Link>
          <button className={PRIMARY_BUTTON_CLASS_NAME} disabled={isSubmitting} type="submit">
            {isSubmitting ? '저장 중...' : '저장'}
          </button>
        </div>
      </footer>
    </form>
  );
}

/** 문의를 불러와 수정 폼을 보여 준다. */
export function ChoidolsangInquiryEditForm({ code }: { code: string }) {
  return (
    <DataLoader load={getEditableInquiry} loadKey={code} noun="문의">
      {(inquiry) => <ChoidolsangInquiryForm inquiry={inquiry} />}
    </DataLoader>
  );
}
