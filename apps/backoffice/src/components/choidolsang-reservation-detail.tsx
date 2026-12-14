'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataLoader } from '@/components/data-loader';
import {
  DetailHead,
  InfoGroup,
  InfoItem,
  InfoLink,
  InfoSheet,
  InfoTextGroup,
} from '@/components/detail-parts';
import { Icon } from '@/components/icon';
import { PhoneNumber } from '@/components/phone-number';
import { ReservationCancelDialog } from '@/components/reservation-cancel-dialog';
import { ReservationStatusBadge } from '@/components/reservation-status-badge';
import { AdminApiError } from '@/lib/admin-auth-api';
import { refreshNotifications } from '@/lib/admin-notifications';
import { formatInquiryDate, formatSeoulDateTime } from '@/lib/choidolsang-inquiries-api';
import { SHOW_RESERVATION_EXTRA_COMPONENTS } from '@/lib/choidolsang-reservation-visibility';
import {
  ASSIGNEE_UNSET_LABEL,
  BABY_GENDER_LABELS,
  cancelReservation,
  completeReservation,
  EXPENSE_CATEGORY_LABELS,
  formatAssignees,
  getReservation,
  type Reservation,
} from '@/lib/choidolsang-reservations-api';
import { formatWon } from '@/lib/money';
import {
  DANGER_BUTTON_CLASS_NAME,
  FAINT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
} from '@/lib/ui';

function getStatusErrorMessage(error: unknown, action: string): string {
  return error instanceof AdminApiError && error.status === 409
    ? '이미 처리된 예약입니다. 화면을 새로고침해 주세요.'
    : `${action}하지 못했습니다. 잠시 후 다시 시도해 주세요.`;
}

type ReservationActionsProps = {
  reservation: Reservation;
  onChange: (reservation: Reservation) => void;
};

/** [수정] 버튼. 고칠 수 있는지는 백엔드가 정한 isEditable을 따른다 */
function EditLink({ code }: { code: string }) {
  return (
    <Link className={SECONDARY_BUTTON_CLASS_NAME} href={`/choidolsang/reservations/${code}/edit`}>
      수정
    </Link>
  );
}

// 제목 줄 오른쪽 버튼. 예약중: [수정] [예약 취소] [업무 완료]
// 업무 완료 + isEditable(임시 수정, ADR-0029 결정 5): [수정]만. 그 밖의 완료·취소환불 예약은 버튼이 없다.
function ReservationActions({ reservation, onChange }: ReservationActionsProps) {
  const [dialog, setDialog] = useState<'cancel' | 'complete' | null>(null);

  if (reservation.status !== 'reserved') {
    return reservation.isEditable ? <EditLink code={reservation.code} /> : null;
  }

  return (
    <>
      <EditLink code={reservation.code} />
      <button
        className={DANGER_BUTTON_CLASS_NAME}
        onClick={() => setDialog('cancel')}
        type="button"
      >
        예약 취소
      </button>
      <button
        // 행사 일시가 지났으면 warning 테두리로 한 번 더 눈에 띄게 한다(위 경고 띠와 짝).
        className={`${PRIMARY_BUTTON_CLASS_NAME} ${
          reservation.needsCompletion
            ? 'ring-2 ring-[var(--warning)] ring-offset-2 ring-offset-[var(--background)]'
            : ''
        }`}
        onClick={() => setDialog('complete')}
        type="button"
      >
        업무 완료
      </button>

      <ReservationCancelDialog
        isOpen={dialog === 'cancel'}
        onClose={() => setDialog(null)}
        onConfirm={async (refundAmount) => {
          onChange(await cancelReservation(reservation.code, refundAmount));
          refreshNotifications();
          setDialog(null);
        }}
        reservation={reservation}
      />
      <ConfirmDialog
        confirmLabel="업무 완료"
        getErrorMessage={(error) => getStatusErrorMessage(error, '업무 완료 처리')}
        isOpen={dialog === 'complete'}
        message={
          <>
            예약을 <strong>완료</strong>로 바꿉니다. 수입{' '}
            <strong className="tabular-nums">{formatWon(reservation.incomeAmount)}</strong>(최종
            결제 금액에서 지출을 뺀 금액)이 오늘 매출에 반영됩니다. 되돌릴 수 없습니다.
          </>
        }
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          onChange(await completeReservation(reservation.code));
          refreshNotifications();
          setDialog(null);
        }}
        pendingLabel="처리 중..."
        title="업무 완료"
      />
    </>
  );
}

/** 행사 일시가 지났는데 아직 예약중인 예약의 경고 띠 */
function NeedsCompletionBanner({ reservation }: { reservation: Reservation }) {
  if (!reservation.needsCompletion) {
    return null;
  }

  return (
    <div className="mb-3 flex items-center gap-2.5 rounded-[14px] bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]">
      <Icon className="size-[18px] shrink-0" name="bell" />
      <p className="min-w-0">
        <strong className="font-bold">행사 일시가 지났습니다</strong>
        <span className="text-[var(--foreground)]/80">
          {' · '}
          <span className="tabular-nums">{formatSeoulDateTime(reservation.eventAt)}</span> 행사가
          끝났으면 업무 완료를 눌러 주세요.
        </span>
      </p>
    </div>
  );
}

/** 추가 요청 구성품은 한 줄에 하나씩 */
function toComponentLines(components: string[]): string | null {
  return components.length > 0 ? components.map((component) => `· ${component}`).join('\n') : null;
}

/** 지출 칸 값: 줄마다 '떡값 30,000원', 없으면 '없음'(디자인 명세 5절) */
function ExpenseLines({ reservation }: { reservation: Reservation }) {
  if (reservation.expenses.length === 0) {
    return <span className={`font-normal ${FAINT_CLASS_NAME}`}>없음</span>;
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {reservation.expenses.map((expense) => (
        <li className="flex items-baseline gap-1.5" key={expense.id}>
          <span className="text-[13px] font-semibold text-[var(--muted)]">
            {EXPENSE_CATEGORY_LABELS[expense.category]}
          </span>
          <span className="font-bold tabular-nums">{formatWon(expense.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * 금액 묶음. 지금 4칸(최종 결제 금액·예약금·잔금·예약 확정 날짜) 다음 줄에 지출·수입(ADR-0029 결정 8).
 * 취소환불 예약은 수입을 숨긴다(취소 묶음의 취소 수익이 매출).
 */
function AmountGroup({ reservation }: { reservation: Reservation }) {
  return (
    <InfoGroup title="금액">
      <InfoItem isMoney label="최종 결제 금액">
        {formatWon(reservation.totalAmount)}
      </InfoItem>
      <InfoItem isMoney label="예약금">
        {formatWon(reservation.depositAmount)}
      </InfoItem>
      <InfoItem isMoney label="잔금">
        {formatWon(reservation.balanceAmount)}
      </InfoItem>
      <InfoItem label="예약 확정 날짜">
        <span className="tabular-nums">{formatInquiryDate(reservation.confirmedOn)}</span>
      </InfoItem>
      <InfoItem
        label="지출"
        sub={
          reservation.expenses.length > 1 ? (
            <span className="tabular-nums">합계 {formatWon(reservation.expenseAmount)}</span>
          ) : null
        }
      >
        <ExpenseLines reservation={reservation} />
      </InfoItem>
      {reservation.status === 'cancelled' ? null : (
        <InfoItem isMoney label="수입">
          {formatWon(reservation.incomeAmount)}
        </InfoItem>
      )}
    </InfoGroup>
  );
}

/** 취소환불된 예약: 언제 취소했고 얼마를 돌려줬으며 얼마가 매출로 남았는지 */
function CancelGroup({ reservation }: { reservation: Reservation }) {
  if (reservation.status !== 'cancelled') {
    return null;
  }

  // 환불액 도입 전에 기록이 없던 예약은 마이그레이션에서 규칙대로 채웠다. 그래도 없으면 '-'
  const emptyValue = <span className={FAINT_CLASS_NAME}>-</span>;

  return (
    <InfoGroup title="취소">
      <InfoItem label="취소 일시">
        {reservation.cancelledAt ? (
          <span className="tabular-nums">{formatSeoulDateTime(reservation.cancelledAt)}</span>
        ) : (
          emptyValue
        )}
      </InfoItem>
      <InfoItem label="환불 마감일" sub="행사 7일 전까지 전액 환불">
        <span className="tabular-nums">{formatInquiryDate(reservation.refundPolicy.deadline)}</span>
      </InfoItem>
      <InfoItem isMoney label="환불액">
        {reservation.refundAmount === null ? emptyValue : formatWon(reservation.refundAmount)}
      </InfoItem>
      <InfoItem isMoney label="취소 수익" sub="취소한 날 매출에 들어감">
        {reservation.cancelRevenue === null ? emptyValue : formatWon(reservation.cancelRevenue)}
      </InfoItem>
    </InfoGroup>
  );
}

function ReservationBody({ reservation, onChange }: ReservationActionsProps) {
  const { concept } = reservation;

  return (
    <article>
      <DetailHead
        actions={<ReservationActions onChange={onChange} reservation={reservation} />}
        badge={<ReservationStatusBadge status={reservation.status} />}
        code={reservation.code}
        codeLabel="예약"
        copyLabel="예약 번호"
        title={reservation.customerName}
      />

      <NeedsCompletionBanner reservation={reservation} />

      {/* 예약자 이름은 제목에만 둔다. 묶음 순서(사람 → 행사 → 상품 → 금액)로만 중요도를 준다.
          문의는 메뉴에서 숨겨 문의 줄을 두지 않고, 이어진 문의의 문의 내용만 글 묶음으로 보여 준다(ADR-0028). */}
      <InfoSheet label="예약 정보">
        <InfoGroup title="예약자">
          <InfoItem label="연락처">
            <PhoneNumber phone={reservation.customerPhone} />
          </InfoItem>
          <InfoItem label="아기 이름">{reservation.babyName}</InfoItem>
          <InfoItem label="아기 성별">{BABY_GENDER_LABELS[reservation.babyGender]}</InfoItem>
        </InfoGroup>
        <InfoGroup title="행사">
          <InfoItem label="행사 날짜·시간">
            <span className="tabular-nums">{formatSeoulDateTime(reservation.eventAt)}</span>
          </InfoItem>
          <InfoItem label="행사 장소">{reservation.eventLocation}</InfoItem>
          <InfoItem label="참석 인원">
            <span className="tabular-nums">{reservation.guestCount}명</span>
          </InfoItem>
          <InfoItem label="담당자">
            {formatAssignees(reservation.assignees) ?? (
              <span className={FAINT_CLASS_NAME}>{ASSIGNEE_UNSET_LABEL}</span>
            )}
          </InfoItem>
        </InfoGroup>
        <InfoGroup title="상품">
          <InfoItem className="col-span-2 md:col-span-3" label="돌상 컨셉">
            {concept.isDeleted ? (
              <>
                {concept.name} <span className="text-[var(--muted)]">(삭제됨)</span>
              </>
            ) : (
              <InfoLink href={`/choidolsang/concepts/${concept.id}`}>{concept.name}</InfoLink>
            )}
          </InfoItem>
          <InfoItem label="스냅 촬영">{reservation.hasSnap ? '포함' : '미포함'}</InfoItem>
        </InfoGroup>
        {SHOW_RESERVATION_EXTRA_COMPONENTS ? (
          <InfoTextGroup
            text={toComponentLines(reservation.extraComponents)}
            title="추가 요청 구성품"
          />
        ) : null}
        <InfoTextGroup text={reservation.requests} title="추가 요청 사항" />
        <InfoTextGroup text={reservation.inquiryContent} title="문의 내용" />
        <AmountGroup reservation={reservation} />
        <CancelGroup reservation={reservation} />
      </InfoSheet>
    </article>
  );
}

export function ChoidolsangReservationDetail({ code }: { code: string }) {
  return (
    <DataLoader load={getReservation} loadKey={code} noun="예약">
      {(reservation, replace) => <ReservationBody onChange={replace} reservation={reservation} />}
    </DataLoader>
  );
}
