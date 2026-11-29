'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import {
  ADMIN_SERVICE_LABELS,
  ADMIN_SERVICES,
  AdminApiError,
  type AdminService,
  getCurrentAdmin,
  loginAdmin,
  pickAdminService,
} from '@/lib/admin-auth-api';

const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MAX_LENGTH = 128;

const INPUT_CLASS_NAME =
  'h-11 w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 text-base outline-none transition focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand-soft)] disabled:opacity-60';

function getLoginErrorMessage(error: unknown, service: AdminService): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) {
      return '이메일 또는 비밀번호가 올바르지 않습니다.';
    }

    // 비밀번호는 맞았지만 고른 서비스 권한이 없다. 백엔드는 이때 세션을 만들지 않는다(ADR-0014).
    if (error.status === 403) {
      return `이 계정은 ${ADMIN_SERVICE_LABELS[service]} 권한이 없습니다.`;
    }

    if (error.status === 429) {
      return '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    }
  }

  return '로그인 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.';
}

type AdminLoginFormProps = {
  /** 주소의 ?service= 값. 없으면 null */
  requestedService: AdminService | null;
};

export function AdminLoginForm({ requestedService }: AdminLoginFormProps) {
  const router = useRouter();
  const idPrefix = useId();
  const panelId = `${idPrefix}-panel`;
  const tabRefs = useRef<Partial<Record<AdminService, HTMLButtonElement | null>>>({});
  const [service, setService] = useState<AdminService>(requestedService ?? ADMIN_SERVICES[0]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 이미 로그인했는지 확인하는 동안에는 로그인 폼을 보이지 않는다.
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  // 이미 로그인한 상태면 로그인 화면을 보이지 않고 서비스로 보낸다.
  // ?service= 권한이 있으면 그곳, 없으면(또는 값이 없으면) 권한 있는 첫 서비스.
  useEffect(() => {
    let isActive = true;

    getCurrentAdmin()
      .then((admin) => {
        const target = pickAdminService(admin.services, requestedService);

        if (!isActive) {
          return;
        }

        if (target) {
          router.replace(`/${target}`);
          return;
        }

        setIsCheckingSession(false);
      })
      .catch(() => {
        // 401(로그인 안 됨)이나 일시 오류면 로그인 폼을 보인다.
        if (isActive) {
          setIsCheckingSession(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [router, requestedService]);

  function selectService(nextService: AdminService) {
    setService(nextService);
    setErrorMessage('');
  }

  // 탭 목록에서 좌우 화살표로 탭을 이동한다 (WAI-ARIA tabs 패턴).
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }

    event.preventDefault();
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const index = ADMIN_SERVICES.indexOf(service);
    const nextService =
      ADMIN_SERVICES[(index + offset + ADMIN_SERVICES.length) % ADMIN_SERVICES.length];
    selectService(nextService);
    tabRefs.current[nextService]?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await loginAdmin(service, email.trim(), password);
      router.replace(`/${service}`);
    } catch (error) {
      setErrorMessage(getLoginErrorMessage(error, service));
      setIsSubmitting(false);

      // 권한 없음이면 이동하지 않는다. 이메일은 그대로 두고 비밀번호만 비운다.
      if (error instanceof AdminApiError && error.status === 403) {
        setPassword('');
      }
    }
  }

  if (isCheckingSession) {
    return <p className="text-sm text-[var(--muted)]">로그인 정보를 확인하고 있습니다.</p>;
  }

  return (
    <div>
      <div
        aria-label="비즈니스 선택"
        className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-[var(--background)] p-1"
        role="tablist"
      >
        {ADMIN_SERVICES.map((tabService) => {
          const isSelected = tabService === service;

          return (
            <button
              aria-controls={panelId}
              aria-selected={isSelected}
              className={`h-9 cursor-pointer rounded-md text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                isSelected
                  ? 'bg-[var(--surface)] text-[var(--brand)] shadow-(--shadow-xs)'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
              disabled={isSubmitting}
              id={`${idPrefix}-tab-${tabService}`}
              key={tabService}
              onClick={() => selectService(tabService)}
              onKeyDown={handleTabKeyDown}
              ref={(element) => {
                tabRefs.current[tabService] = element;
              }}
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              type="button"
            >
              {ADMIN_SERVICE_LABELS[tabService]}
            </button>
          );
        })}
      </div>

      <form
        aria-labelledby={`${idPrefix}-tab-${service}`}
        className="flex flex-col gap-5"
        id={panelId}
        onSubmit={handleSubmit}
        role="tabpanel"
      >
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">이메일</span>
          <input
            autoComplete="username"
            className={INPUT_CLASS_NAME}
            disabled={isSubmitting}
            inputMode="email"
            maxLength={EMAIL_MAX_LENGTH}
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="admin@example.com"
            required
            type="email"
            value={email}
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">비밀번호</span>
          <div className="relative">
            <input
              autoComplete="current-password"
              className={`${INPUT_CLASS_NAME} pr-12`}
              disabled={isSubmitting}
              maxLength={PASSWORD_MAX_LENGTH}
              name="password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type={isPasswordVisible ? 'text' : 'password'}
              value={password}
            />
            <button
              aria-label={isPasswordVisible ? '비밀번호 숨기기' : '비밀번호 보기'}
              aria-pressed={isPasswordVisible}
              className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-md text-[var(--muted)] hover:text-[var(--foreground)] focus-visible:text-[var(--brand)] focus-visible:outline-none"
              onClick={() => setIsPasswordVisible((visible) => !visible)}
              title={isPasswordVisible ? '비밀번호 숨기기' : '비밀번호 보기'}
              type="button"
            >
              <Icon name={isPasswordVisible ? 'eye-off' : 'eye'} />
            </button>
          </div>
        </label>

        {errorMessage ? (
          <p
            className="rounded-md bg-[var(--error-soft)] px-3 py-2 text-sm text-[var(--error)]"
            role="alert"
          >
            {errorMessage}
          </p>
        ) : null}

        <button
          className="mt-1 h-11 cursor-pointer rounded-md bg-[var(--brand)] font-semibold text-[var(--on-accent)] transition hover:bg-[var(--brand-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isSubmitting}
          type="submit"
        >
          {isSubmitting ? '로그인 중...' : '로그인'}
        </button>
      </form>
    </div>
  );
}
