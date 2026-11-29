'use client';

import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { AdminApiError } from '@/lib/admin-auth-api';
import { formatInquiryDate } from '@/lib/choidolsang-inquiries-api';
import type { Reservation } from '@/lib/choidolsang-reservations-api';
import { formatWon, parseAmountText, toAmountText } from '@/lib/money';
import {
  DANGER_PRIMARY_BUTTON_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  INPUT_CLASS_NAME,
  INPUT_UNIT_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';

type ReservationCancelDialogProps = {
  reservation: Reservation;
  isOpen: boolean;
  onClose: () => void;
  /** 환불액(원)으로 취소한다. 실패하면 오류를 던진다. */
  onConfirm: (refundAmount: number) => Promise<void>;
};

function getErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError && error.status === 409) {
    return '이미 처리되었거나 그사이 바뀐 예약입니다. 화면을 새로고침해 주세요.';
  }

  if (error instanceof AdminApiError && error.status === 400) {
    return '환불액을 다시 확인해 주세요. 0원부터 예약금까지 입력할 수 있습니다.';
  }

  return '예약을 취소하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

function PreviewRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[13px] font-semibold text-[var(--muted)]">{label}</dt>
      <dd className={`tabular-nums ${strong ? 'text-[15px] font-extrabold' : 'font-bold'}`}>
        {value}
      </dd>
    </div>
  );
}

// 예약 취소 확인 모달 (공통 모달 모양, docs/design/goodplace-style-guide.md '모달').
// 환불 마감일을 알려 주고, 환불액은 규칙값으로 채우되 고칠 수 있다. 취소 수익(= 예약금 - 환불액)을 미리 보여 준다.
// 사람이 확정해야 함: 환불·취소 수익 계산 규칙(ADR-0012).
export function ReservationCancelDialog({
  reservation,
  isOpen,
  onClose,
  onConfirm,
}: ReservationCancelDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const refundId = useId();
  const hintId = useId();
  const { depositAmount, refundPolicy } = reservation;
  const defaultText = toAmountText(String(refundPolicy.defaultRefundAmount));
  const [refundText, setRefundText] = useState(defaultText);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const refundAmount = parseAmountText(refundText);
  const isOverDeposit = refundAmount !== null && refundAmount > depositAmount;
  const isRefundable = refundPolicy.defaultRefundAmount > 0;

  // 열 때마다 규칙값으로 다시 채운다.
  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (isOpen && !dialog.open) {
      setRefundText(defaultText);
      setErrorMessage('');
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen, defaultText]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (refundAmount === null) {
      setErrorMessage('환불액을 입력해 주세요. 돌려주지 않으면 0을 입력합니다.');
      return;
    }

    if (isOverDeposit) {
      setErrorMessage(`환불액은 예약금(${formatWon(depositAmount)})보다 클 수 없습니다.`);
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await onConfirm(refundAmount);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      aria-labelledby={titleId}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-[20px] border-0 bg-[var(--surface)] p-0 text-[var(--foreground)] shadow-(--shadow-pop) backdrop:bg-[var(--backdrop)]"
      onCancel={(event) => {
        if (isSubmitting) {
          event.preventDefault();
        }
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <form className="flex flex-col gap-4 p-6" onSubmit={handleSubmit}>
        <h2 className="text-lg font-extrabold" id={titleId}>
          예약 취소
        </h2>
        <p className="text-sm leading-6">
          예약을 취소하면 상태가 <strong>취소환불</strong>로 바뀌고, 이어진 문의도{' '}
          <strong>취소</strong>로 바뀝니다. 되돌릴 수 없습니다.
        </p>

        <div className="rounded-xl bg-[var(--background)] px-4 py-3 text-sm leading-6">
          <p>
            환불 마감일은{' '}
            <strong className="tabular-nums">{formatInquiryDate(refundPolicy.deadline)}</strong>
            (행사 7일 전)입니다.
          </p>
          <p className="text-[var(--muted)]">
            마감일까지 취소하면 예약금 전액을 돌려주고, 그 뒤에는 돌려주지 않습니다. 오늘 취소는{' '}
            <strong className="text-[var(--foreground)]">
              {isRefundable ? '전액 환불 대상' : '환불 없음'}
            </strong>
            입니다.
          </p>
        </div>

        <fieldset className="flex flex-col gap-2" disabled={isSubmitting}>
          <legend className="sr-only">환불액</legend>
          <div className="flex items-center justify-between gap-3">
            <label className="text-sm font-semibold" htmlFor={refundId}>
              환불액
              <span aria-hidden="true" className="ml-0.5 text-[var(--error)]">
                *
              </span>
            </label>
            {refundText !== defaultText ? (
              <button
                className={TEXT_BUTTON_CLASS_NAME}
                onClick={() => setRefundText(defaultText)}
                type="button"
              >
                규칙값으로 되돌리기
              </button>
            ) : null}
          </div>
          <div className="relative">
            <input
              aria-describedby={hintId}
              aria-invalid={isOverDeposit || undefined}
              className={`${INPUT_CLASS_NAME} pr-10 text-right tabular-nums`}
              id={refundId}
              inputMode="numeric"
              onChange={(event) => setRefundText(toAmountText(event.target.value))}
              placeholder="0"
              required
              value={refundText}
            />
            <span className={INPUT_UNIT_CLASS_NAME}>원</span>
          </div>
          <p className={`text-xs ${FAINT_CLASS_NAME}`} id={hintId}>
            규칙값 {formatWon(refundPolicy.defaultRefundAmount)}으로 채웠습니다. 0원부터 예약금까지
            고칠 수 있습니다.
          </p>
        </fieldset>

        <dl className="flex flex-col gap-1.5 border-t border-[var(--line)]/60 pt-3">
          <PreviewRow label="예약금" value={formatWon(depositAmount)} />
          <PreviewRow
            label="환불액"
            value={refundAmount === null ? '-' : formatWon(refundAmount)}
          />
          <PreviewRow
            label="취소 수익 (매출로 잡힘)"
            strong
            value={
              refundAmount === null || isOverDeposit ? '-' : formatWon(depositAmount - refundAmount)
            }
          />
        </dl>

        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button
            className={SECONDARY_BUTTON_CLASS_NAME}
            disabled={isSubmitting}
            onClick={onClose}
            type="button"
          >
            닫기
          </button>
          <button
            className={DANGER_PRIMARY_BUTTON_CLASS_NAME}
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? '취소 중...' : '예약 취소'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
