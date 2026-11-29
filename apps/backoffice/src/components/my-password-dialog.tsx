'use client';

import { type FormEvent, useEffect, useId, useState } from 'react';
import { Modal } from '@/components/modal';
import { PasswordInput } from '@/components/password-input';
import { ADMIN_PASSWORD_MIN_LENGTH, changeMyPassword } from '@/lib/admin-accounts-api';
import { AdminApiError } from '@/lib/admin-auth-api';
import {
  ERROR_BOX_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
} from '@/lib/ui';

type MyPasswordDialogProps = {
  isOpen: boolean;
  onClose: () => void;
};

function getErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError && error.status === 400) {
    return '현재 비밀번호가 맞지 않거나 새 비밀번호가 규칙에 맞지 않습니다.';
  }

  if (error instanceof AdminApiError && error.status === 401) {
    return '로그인이 끝났습니다. 다시 로그인해 주세요.';
  }

  return '비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

// 헤더 관리자 메뉴의 '내 비밀번호 바꾸기' (ADR-0015).
// 현재 비밀번호를 확인한 뒤 바꾼다. 지금 로그인은 유지되고 다른 곳의 로그인은 끊긴다.
export function MyPasswordDialog({ isOpen, onClose }: MyPasswordDialogProps) {
  const idPrefix = useId();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isDone, setIsDone] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 열 때마다 비운다(비밀번호를 화면에 남기지 않는다).
  useEffect(() => {
    if (isOpen) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setErrorMessage('');
      setIsDone(false);
    }
  }, [isOpen]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (newPassword.length < ADMIN_PASSWORD_MIN_LENGTH) {
      setErrorMessage(`새 비밀번호는 ${ADMIN_PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('새 비밀번호와 확인이 다릅니다.');
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await changeMyPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setIsDone(true);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  const formId = `${idPrefix}-form`;

  return (
    <Modal
      footer={
        isDone ? (
          <button className={PRIMARY_BUTTON_CLASS_NAME} onClick={onClose} type="button">
            닫기
          </button>
        ) : (
          <>
            <button
              className={SECONDARY_BUTTON_CLASS_NAME}
              disabled={isSubmitting}
              onClick={onClose}
              type="button"
            >
              취소
            </button>
            <button
              className={PRIMARY_BUTTON_CLASS_NAME}
              disabled={isSubmitting}
              form={formId}
              type="submit"
            >
              {isSubmitting ? '바꾸는 중...' : '바꾸기'}
            </button>
          </>
        )
      }
      isOpen={isOpen}
      onClose={onClose}
      title="내 비밀번호 바꾸기"
    >
      {isDone ? (
        <output className="block text-sm leading-6">
          비밀번호를 바꿨습니다. 다른 기기에 남아 있던 로그인은 끊겼습니다.
        </output>
      ) : (
        <form className="flex flex-col gap-4" id={formId} onSubmit={handleSubmit}>
          <fieldset className="flex flex-col gap-4" disabled={isSubmitting}>
            <legend className="sr-only">비밀번호</legend>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-semibold" htmlFor={`${idPrefix}-current`}>
                현재 비밀번호
              </label>
              <PasswordInput
                autoComplete="current-password"
                autoFocus
                id={`${idPrefix}-current`}
                onChange={setCurrentPassword}
                value={currentPassword}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-semibold" htmlFor={`${idPrefix}-new`}>
                새 비밀번호
              </label>
              <PasswordInput
                autoComplete="new-password"
                id={`${idPrefix}-new`}
                onChange={setNewPassword}
                value={newPassword}
              />
              <p className="text-xs text-[var(--muted)]">
                {ADMIN_PASSWORD_MIN_LENGTH}자 이상으로 입력해 주세요.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-semibold" htmlFor={`${idPrefix}-confirm`}>
                새 비밀번호 확인
              </label>
              <PasswordInput
                autoComplete="new-password"
                id={`${idPrefix}-confirm`}
                onChange={setConfirmPassword}
                value={confirmPassword}
              />
            </div>
          </fieldset>
          {errorMessage ? (
            <p className={ERROR_BOX_CLASS_NAME} role="alert">
              {errorMessage}
            </p>
          ) : null}
        </form>
      )}
    </Modal>
  );
}
