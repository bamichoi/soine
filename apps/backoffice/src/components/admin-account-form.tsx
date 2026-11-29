'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { ServiceToggle } from '@/components/admin-account-parts';
import { FormField } from '@/components/form-field';
import { PasswordInput } from '@/components/password-input';
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  accountsPath,
  createAdminAccount,
} from '@/lib/admin-accounts-api';
import { AdminApiError, type AdminService } from '@/lib/admin-auth-api';
import { useCurrentAdmin } from '@/lib/current-admin';
import {
  ERROR_BOX_CLASS_NAME,
  HERO_CLASS_NAME,
  INPUT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
} from '@/lib/ui';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(email: string, name: string, password: string, services: AdminService[]) {
  if (!EMAIL_PATTERN.test(email)) {
    return '이메일을 확인해 주세요.';
  }

  if (!name) {
    return '이름을 입력해 주세요.';
  }

  if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return `임시 비밀번호는 ${ADMIN_PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`;
  }

  return services.length > 0 ? null : '서비스 권한을 하나 이상 골라 주세요.';
}

// 새 계정 만들기 (ADR-0015). 서비스 권한은 처음에 지금 서비스 하나를 켜 둔다.
export function AdminAccountForm() {
  const router = useRouter();
  const { service } = useCurrentAdmin();
  const idPrefix = useId();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [services, setServices] = useState<AdminService[]>([service]);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const listPath = accountsPath(service);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const input = {
      email: email.trim().toLowerCase(),
      name: name.trim(),
      password,
      services,
    };
    const invalid = validate(input.email, input.name, input.password, input.services);

    if (invalid) {
      setErrorMessage(invalid);
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const account = await createAdminAccount(input);
      router.push(accountsPath(service, `/${account.id}`));
    } catch (error) {
      setIsSubmitting(false);

      if (error instanceof AdminApiError && error.status === 409) {
        setErrorMessage('이미 이 이메일로 만든 계정이 있습니다.');
        return;
      }

      setErrorMessage(
        error instanceof AdminApiError && error.status === 400
          ? '입력한 내용을 다시 확인해 주세요.'
          : '계정을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    }
  }

  return (
    <form aria-label="새 계정" className={HERO_CLASS_NAME} onSubmit={handleSubmit}>
      <fieldset className="flex flex-col gap-5" disabled={isSubmitting}>
        <legend className="sr-only">계정 정보</legend>
        <FormField
          hint="로그인할 때 쓰는 이메일입니다. 대소문자는 구분하지 않습니다."
          htmlFor={`${idPrefix}-email`}
          label="이메일"
          required
        >
          <input
            autoComplete="off"
            className={`${INPUT_CLASS_NAME} sm:w-80`}
            id={`${idPrefix}-email`}
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            required
            spellCheck={false}
            type="email"
            value={email}
          />
        </FormField>
        <FormField htmlFor={`${idPrefix}-name`} label="이름" required>
          <input
            className={`${INPUT_CLASS_NAME} sm:w-64`}
            id={`${idPrefix}-name`}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </FormField>
        <FormField
          hint={`${ADMIN_PASSWORD_MIN_LENGTH}자 이상. 이 비밀번호를 당사자에게 따로 전달하세요.`}
          htmlFor={`${idPrefix}-password`}
          label="임시 비밀번호"
          required
        >
          <PasswordInput
            autoComplete="new-password"
            className="sm:w-80"
            id={`${idPrefix}-password`}
            onChange={setPassword}
            value={password}
          />
        </FormField>
        <FormField hint="하나 이상 골라 주세요." label="서비스 권한" required>
          <div className="pt-1">
            <ServiceToggle onChange={setServices} value={services} />
          </div>
        </FormField>
      </fieldset>

      <footer className="mt-8 flex flex-col gap-3">
        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Link className={SECONDARY_BUTTON_CLASS_NAME} href={listPath}>
            취소
          </Link>
          <button className={PRIMARY_BUTTON_CLASS_NAME} disabled={isSubmitting} type="submit">
            {isSubmitting ? '만드는 중...' : '계정 만들기'}
          </button>
        </div>
      </footer>
    </form>
  );
}
