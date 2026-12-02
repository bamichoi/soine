'use client';

import type { RefObject } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { newIdempotencyKey } from '@/lib/agent-api';
import {
  AgentApiError,
  FOLLOW_UP_SEND_FAILED_TEXT,
  type FollowUpSubmitOutcome,
  followUpSubmitOutcome,
} from '@/lib/agent-errors';
import { formatEndDate, INTERVAL_LABELS, keepIdempotencyKey } from '@/lib/agent-follow-up-start';
import type { FollowUpObservationInterval, FollowUpStartResponse } from '@/lib/agent-types';

// 평가 시작 확인 창 (docs/design/follow-up-start.md 5절). 폼(F3)·상세 '등록됨'(F4)이 같이 쓴다.
// 되돌릴 수 없는 쓰기라 한 번 더 묻는다. 사람이 확정해야 함: 멱등 키 수명(ADR-0023 5).
// 열 때 포커스는 첫 버튼 "돌아가기"(실수로 Enter를 눌러 시작하지 않게).

type FollowUpStartDialogProps = {
  op: 'create' | 'start';
  isOpen: boolean;
  onClose: () => void;
  decisionTitle: string;
  metricLabel: string;
  metricSummary: string | null;
  targetValue: number | null;
  observationDays: number | null;
  observationInterval: FollowUpObservationInterval | null;
  observationEndsAt: Date | null;
  /** 멱등 키. 폼 값을 고치면 부르는 쪽이 null로 버린다 */
  keyRef: RefObject<string | null>;
  send: (idempotencyKey: string) => Promise<FollowUpStartResponse>;
  onSuccess: (response: FollowUpStartResponse) => void;
  /** 창을 닫고 처리할 응답(후보 목록으로, 상세 다시 읽기, 로그인 등) */
  onOutcome: (outcome: Exclude<FollowUpSubmitOutcome, { kind: 'dialog' }>) => void;
};

const DT_CLASS_NAME = 'text-[13px] font-semibold text-[var(--muted)]';
const DD_CLASS_NAME = 'min-w-0 font-semibold break-words';
const SUB_CLASS_NAME = 'block text-xs font-medium text-[var(--muted)]';

export function FollowUpStartDialog({
  op,
  isOpen,
  onClose,
  decisionTitle,
  metricLabel,
  metricSummary,
  targetValue,
  observationDays,
  observationInterval,
  observationEndsAt,
  keyRef,
  send,
  onSuccess,
  onOutcome,
}: FollowUpStartDialogProps) {
  async function handleConfirm() {
    const key = keyRef.current ?? newIdempotencyKey();
    keyRef.current = key;

    try {
      const response = await send(key);
      keyRef.current = null;
      onSuccess(response);
    } catch (error) {
      const apiError = error instanceof AgentApiError ? error : new AgentApiError(0, null);

      if (!keepIdempotencyKey(apiError.status, apiError.code)) {
        keyRef.current = null;
      }

      const outcome = followUpSubmitOutcome(
        op,
        apiError.status,
        apiError.code,
        apiError.retryAfter,
      );

      if (outcome.kind === 'dialog') {
        throw new Error(outcome.message);
      }

      onOutcome(outcome);
    }
  }

  const passed = observationEndsAt !== null && observationEndsAt.getTime() < Date.now();
  const observation =
    observationDays !== null
      ? `${observationDays}일${observationInterval ? ` · ${INTERVAL_LABELS[observationInterval]}` : ''}`
      : null;

  return (
    <ConfirmDialog
      cancelLabel="돌아가기"
      confirmLabel="평가 시작"
      getErrorMessage={(error) =>
        error instanceof Error ? error.message : FOLLOW_UP_SEND_FAILED_TEXT
      }
      isOpen={isOpen}
      message={
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            <dt className={DT_CLASS_NAME}>결정</dt>
            <dd className={DD_CLASS_NAME}>{decisionTitle}</dd>
            <dt className={DT_CLASS_NAME}>지표</dt>
            <dd className={DD_CLASS_NAME}>
              {metricLabel || '-'}
              {metricSummary ? <span className={SUB_CLASS_NAME}>{metricSummary}</span> : null}
            </dd>
            {targetValue !== null ? (
              <>
                <dt className={DT_CLASS_NAME}>목표값</dt>
                <dd className={`${DD_CLASS_NAME} tabular-nums`}>
                  {targetValue.toLocaleString('ko-KR')}
                </dd>
              </>
            ) : null}
            {observation ? (
              <>
                <dt className={DT_CLASS_NAME}>관찰</dt>
                <dd className={DD_CLASS_NAME}>
                  {observation}
                  {observationEndsAt ? (
                    <span className={SUB_CLASS_NAME}>
                      {passed
                        ? '기간이 이미 지나 곧 평가해요'
                        : `${formatEndDate(observationEndsAt)}에 끝나요`}
                    </span>
                  ) : null}
                </dd>
              </>
            ) : null}
          </dl>
          <p
            className="rounded-xl bg-[var(--warning-soft)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--warning)]"
            role="note"
          >
            시작하면 soine에서 고치거나 지울 수 없어요.
          </p>
        </div>
      }
      onClose={onClose}
      onConfirm={handleConfirm}
      pendingLabel="시작하는 중"
      title="평가를 시작할까요?"
    />
  );
}
