'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { GroupHead } from '@/components/page-parts';
import { formatDayHeadingFrom, formatMonthDay } from '@/lib/calendar';
import { getSeoulToday, toSeoulDateAndTime } from '@/lib/choidolsang-inquiries-api';
import {
  addMeetingSchedule,
  getMeetingScheduleConflict,
  type MeetingDetail,
  type MeetingSchedule,
  removeMeetingSchedule,
  updateMeetingSchedule,
} from '@/lib/goodplace-cases-api';
import { formatCount, formatMeetingSequence } from '@/lib/goodplace-format';
import {
  CARD_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  INPUT_CLASS_NAME,
  INPUT_TEXTAREA_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TAG_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 미팅 상세의 '미팅 일정' 묶음 (docs/design/goodplace-schedule-modal.md 4-2~4-4, ADR-0026).
// 일정은 시각순, 늘 1건 이상이다. 진행중단 미팅은 추가·수정·삭제를 숨긴다(백엔드도 409).

const FIELD_LABEL_CLASS_NAME = 'mb-1.5 block text-[13px] font-semibold text-[var(--muted)]';
const NEXT_TAG_CLASS_NAME = TAG_CLASS_NAME.replace(
  'bg-[var(--background)] text-[var(--muted)]',
  'bg-[var(--brand-soft)] text-[var(--brand-strong)]',
);

/** 12월 5일 (토) 14:00 (해가 다르면 해를 붙인다) */
function formatScheduleAt(meetAt: string, today: string): string {
  const { date, time } = toSeoulDateAndTime(meetAt);
  return `${formatDayHeadingFrom(date, today)} ${time}`;
}

function saveErrorText(error: unknown): string {
  switch (getMeetingScheduleConflict(error)) {
    case 'taken':
      return '이 미팅에 같은 시각 일정이 이미 있어요.';
    case 'stopped':
      return '진행중단된 미팅이라 일정을 바꿀 수 없어요.';
    default:
      return '일정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
}

function removeErrorText(error: unknown): string {
  switch (getMeetingScheduleConflict(error)) {
    case 'lastSchedule':
      return '하나뿐인 일정은 지울 수 없어요.';
    case 'stopped':
      return '진행중단된 미팅이라 일정을 바꿀 수 없어요.';
    default:
      return '일정을 지우지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
}

/** 일정 추가·수정 모달. schedule이 있으면 수정이다. */
function MeetingScheduleDialog({
  meeting,
  schedule,
  onClose,
  onSaved,
}: {
  meeting: MeetingDetail;
  schedule: MeetingSchedule | null;
  onClose: () => void;
  onSaved: (next: MeetingDetail) => void;
}) {
  const initial = schedule ? toSeoulDateAndTime(schedule.meetAt) : { date: '', time: '' };
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [memo, setMemo] = useState(schedule?.memo ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const dateId = useId();
  const timeId = useId();
  const memoId = useId();
  const isEdit = schedule !== null;
  // 첫 미팅 날짜를 바꾸면 계약 성사률의 달이 바뀔 수 있다.
  const movesFirstMeeting = schedule?.sequence === 1 && date !== initial.date;

  async function save() {
    if (!(date && time)) {
      return;
    }

    setIsSaving(true);
    setErrorMessage('');
    const input = { meetAt: `${date}T${time}:00+09:00`, memo: memo.trim() || null };

    try {
      onSaved(
        schedule
          ? await updateMeetingSchedule(meeting.code, schedule.id, input)
          : await addMeetingSchedule(meeting.code, input),
      );
    } catch (error) {
      setErrorMessage(saveErrorText(error));
      setIsSaving(false);
    }
  }

  return (
    <Modal
      description={
        schedule ? `${meeting.title} · ${formatMeetingSequence(schedule.sequence)}` : meeting.title
      }
      footer={
        <div className="flex gap-2">
          <button className={SECONDARY_BUTTON_CLASS_NAME} onClick={onClose} type="button">
            취소
          </button>
          <button
            className={PRIMARY_BUTTON_CLASS_NAME}
            disabled={!(date && time) || isSaving}
            onClick={() => void save()}
            type="button"
          >
            {isSaving ? '저장 중...' : isEdit ? '저장' : '추가'}
          </button>
        </div>
      }
      isOpen
      onClose={onClose}
      title={isEdit ? '미팅 일정 수정' : '미팅 일정 추가'}
    >
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className={FIELD_LABEL_CLASS_NAME} htmlFor={dateId}>
              날짜 <span className="text-[var(--error)]">*</span>
            </label>
            <input
              className={INPUT_CLASS_NAME}
              data-autofocus
              id={dateId}
              onChange={(event) => setDate(event.target.value)}
              required
              type="date"
              value={date}
            />
          </div>
          <div className="min-w-0">
            <label className={FIELD_LABEL_CLASS_NAME} htmlFor={timeId}>
              시간 <span className="text-[var(--error)]">*</span>
            </label>
            <input
              className={INPUT_CLASS_NAME}
              id={timeId}
              onChange={(event) => setTime(event.target.value)}
              required
              step={600}
              type="time"
              value={time}
            />
          </div>
        </div>
        <div>
          <label className={FIELD_LABEL_CLASS_NAME} htmlFor={memoId}>
            메모
          </label>
          <textarea
            className={INPUT_TEXTAREA_CLASS_NAME}
            id={memoId}
            maxLength={1000}
            onChange={(event) => setMemo(event.target.value)}
            placeholder="예: 연남동 매물 2곳 같이 보기"
            rows={3}
            value={memo}
          />
        </div>
        {movesFirstMeeting ? (
          <p className="text-[13px] text-[var(--warning)]">
            첫 미팅 일시가 바뀌면 계약 성사률의 달이 바뀔 수 있어요.
          </p>
        ) : null}
        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function ScheduleRow({
  schedule,
  today,
  isPast,
  isNext,
  canChange,
  isOnly,
  editRef,
  onEdit,
  onRemove,
}: {
  schedule: MeetingSchedule;
  today: string;
  isPast: boolean;
  isNext: boolean;
  canChange: boolean;
  isOnly: boolean;
  editRef: (element: HTMLButtonElement | null) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const hintId = useId();
  const at = formatScheduleAt(schedule.meetAt, today);

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 py-3.5 md:grid-cols-[188px_minmax(0,1fr)_auto]">
      <p className={`text-[15px] font-bold tabular-nums ${isPast ? 'text-[var(--muted)]' : ''}`}>
        {at}
        {isPast ? <span className="sr-only">, 지난 일정</span> : null}
      </p>
      <div className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:row-start-1 md:col-start-2">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={TAG_CLASS_NAME}>{formatMeetingSequence(schedule.sequence)}</span>
          {isNext ? <span className={NEXT_TAG_CLASS_NAME}>다음</span> : null}
        </span>
        {schedule.memo ? (
          <p className="mt-1 text-sm break-words whitespace-pre-wrap text-[var(--muted)]">
            {schedule.memo}
          </p>
        ) : null}
      </div>
      {canChange ? (
        <div className="col-start-2 row-start-1 flex gap-3 md:col-start-3">
          <button
            aria-label={`${at} 일정 수정`}
            className={TEXT_BUTTON_CLASS_NAME}
            onClick={onEdit}
            ref={editRef}
            type="button"
          >
            수정
          </button>
          <button
            aria-describedby={isOnly ? hintId : undefined}
            aria-label={`${at} 일정 삭제`}
            className={`${TEXT_BUTTON_CLASS_NAME} hover:text-[var(--error)]`}
            disabled={isOnly}
            onClick={onRemove}
            type="button"
          >
            삭제
          </button>
        </div>
      ) : null}
      {canChange && isOnly ? (
        <p className={`col-span-full text-xs ${FAINT_CLASS_NAME}`} id={hintId}>
          하나뿐인 일정은 지울 수 없어요.
        </p>
      ) : null}
    </li>
  );
}

export function GoodplaceMeetingSchedules({
  meeting,
  onChange,
}: {
  meeting: MeetingDetail;
  onChange: (next: MeetingDetail) => void;
}) {
  const [editing, setEditing] = useState<MeetingSchedule | 'new' | null>(null);
  const [removing, setRemoving] = useState<MeetingSchedule | null>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const editRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocusRef = useRef<(() => HTMLElement | null | undefined) | null>(null);
  const today = getSeoulToday();
  const now = Date.now();
  const { schedules } = meeting;
  const canChange = meeting.status !== 'stopped';
  const nextId = schedules.find((schedule) => Date.parse(schedule.meetAt) >= now)?.id ?? null;

  useEffect(() => {
    const target = pendingFocusRef.current;

    if (target) {
      pendingFocusRef.current = null;
      target()?.focus();
    }
  });

  /** 지울 일정이 첫 일정이면 남은 일정 중 가장 이른 날(새 첫 미팅) */
  function nextFirstDate(schedule: MeetingSchedule): string | null {
    if (schedule.sequence !== 1) {
      return null;
    }

    const rest = schedules.find((item) => item.id !== schedule.id);
    return rest ? formatMonthDay(toSeoulDateAndTime(rest.meetAt).date) : null;
  }

  const removingNewFirst = removing ? nextFirstDate(removing) : null;

  return (
    <>
      <GroupHead count={`${formatCount(schedules.length)}건`} title="미팅 일정">
        {canChange ? (
          <button
            className={SMALL_BUTTON_CLASS_NAME}
            onClick={() => setEditing('new')}
            ref={addButtonRef}
            type="button"
          >
            <Icon className="size-3.5" name="plus" />
            일정 추가
          </button>
        ) : null}
      </GroupHead>
      {canChange ? null : (
        <p className="mb-2 text-[13px] text-[var(--muted)]">
          진행중단된 미팅이라 일정을 바꿀 수 없어요. 미팅을 재개하면 바꿀 수 있어요.
        </p>
      )}
      <section aria-label="미팅 일정" className={`${CARD_CLASS_NAME} px-5 py-1 md:px-6`}>
        <ol className="divide-y divide-[var(--line)]/60">
          {schedules.map((schedule) => (
            <ScheduleRow
              canChange={canChange}
              editRef={(element) => {
                if (element) {
                  editRefs.current.set(schedule.id, element);
                } else {
                  editRefs.current.delete(schedule.id);
                }
              }}
              isNext={schedule.id === nextId}
              isOnly={schedules.length === 1}
              isPast={Date.parse(schedule.meetAt) < now}
              key={schedule.id}
              onEdit={() => setEditing(schedule)}
              onRemove={() => setRemoving(schedule)}
              schedule={schedule}
              today={today}
            />
          ))}
        </ol>
      </section>

      {editing ? (
        <MeetingScheduleDialog
          meeting={meeting}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            const target = editing;
            pendingFocusRef.current = () =>
              target === 'new' ? addButtonRef.current : editRefs.current.get(target.id);
            setEditing(null);
            onChange(next);
          }}
          schedule={editing === 'new' ? null : editing}
        />
      ) : null}

      <ConfirmDialog
        confirmLabel="삭제"
        getErrorMessage={removeErrorText}
        isOpen={removing !== null}
        message={
          removing ? (
            <>
              <strong>{formatScheduleAt(removing.meetAt, today)}</strong> 일정을 지울까요? 지운
              일정은 되돌릴 수 없어요.
              {removingNewFirst ? (
                <span className="mt-2 block text-[var(--warning)]">
                  첫 미팅 일시가 {removingNewFirst}로 바뀝니다. 계약 성사률의 달이 바뀔 수 있어요.
                </span>
              ) : null}
            </>
          ) : null
        }
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) {
            return;
          }

          const next = await removeMeetingSchedule(meeting.code, removing.id);
          pendingFocusRef.current = () => addButtonRef.current;
          setRemoving(null);
          onChange(next);
        }}
        pendingLabel="지우는 중..."
        title="미팅 일정 삭제"
        tone="danger"
      />
    </>
  );
}
