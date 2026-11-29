'use client';

import { useState } from 'react';
import { Icon } from '@/components/icon';
import { ADMIN_PASSWORD_MAX_LENGTH } from '@/lib/admin-accounts-api';
import { ICON_BUTTON_CLASS_NAME, INPUT_CLASS_NAME } from '@/lib/ui';

type PasswordInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** current-password(지금 비밀번호) 또는 new-password(새·임시 비밀번호) */
  autoComplete: 'current-password' | 'new-password';
  autoFocus?: boolean;
  className?: string;
};

// 비밀번호 입력칸 + 오른쪽 보기/숨기기 버튼.
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  autoFocus = false,
  className = '',
}: PasswordInputProps) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className={`relative ${className}`}>
      <input
        autoComplete={autoComplete}
        className={`${INPUT_CLASS_NAME} pr-12`}
        data-autofocus={autoFocus ? true : undefined}
        id={id}
        maxLength={ADMIN_PASSWORD_MAX_LENGTH}
        onChange={(event) => onChange(event.target.value)}
        required
        spellCheck={false}
        type={isVisible ? 'text' : 'password'}
        value={value}
      />
      <button
        aria-controls={id}
        aria-label={isVisible ? '비밀번호 숨기기' : '비밀번호 보기'}
        aria-pressed={isVisible}
        className={`absolute top-1/2 right-1.5 -translate-y-1/2 ${ICON_BUTTON_CLASS_NAME}`}
        onClick={() => setIsVisible((visible) => !visible)}
        type="button"
      >
        <Icon className="size-4" name={isVisible ? 'eye-off' : 'eye'} />
      </button>
    </div>
  );
}
