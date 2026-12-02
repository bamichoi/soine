'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import {
  AccountLockBadge,
  AccountServiceTags,
  SelfTag,
  ServiceToggle,
} from '@/components/admin-account-parts';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataLoader } from '@/components/data-loader';
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog';
import { InfoGroup, InfoItem, InfoSheet } from '@/components/detail-parts';
import { Modal } from '@/components/modal';
import { GroupHead, HeadMeta, PageHead } from '@/components/page-parts';
import { PasswordInput } from '@/components/password-input';
import { PushServiceSwitches } from '@/components/push-service-switches';
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  type AdminAccount,
  accountsPath,
  deleteAdminAccount,
  formatAccountDate,
  getAdminAccount,
  renameAdminAccount,
  replaceAdminAccountServices,
  resetAdminAccountPassword,
  setAdminAccountPushService,
  unlockAdminAccount,
} from '@/lib/admin-accounts-api';
import { AdminApiError, type AdminService } from '@/lib/admin-auth-api';
import { formatChangedAt } from '@/lib/admin-push-state';
import { useCurrentAdmin } from '@/lib/current-admin';
import {
  CARD_CLASS_NAME,
  DANGER_BUTTON_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  INPUT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';

type Dialog = 'rename' | 'password' | 'unlock' | 'delete' | null;

function sameServices(a: readonly AdminService[], b: readonly AdminService[]): boolean {
  return a.length === b.length && a.every((service) => b.includes(service));
}

// ---------------------------------------------------------------- 이름 수정

function RenameDialog({
  account,
  isOpen,
  onClose,
  onSaved,
}: {
  account: AdminAccount;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (account: AdminAccount) => void;
}) {
  const idPrefix = useId();
  const [name, setName] = useState(account.name);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(account.name);
      setErrorMessage('');
    }
  }, [isOpen, account.name]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!name.trim()) {
      setErrorMessage('이름을 입력해 주세요.');
      return;
    }

    setIsSubmitting(true);

    try {
      onSaved(await renameAdminAccount(account.id, name.trim()));
    } catch (error) {
      setErrorMessage(
        error instanceof AdminApiError && error.status === 404
          ? '계정을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.'
          : '이름을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      footer={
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
            form={`${idPrefix}-form`}
            type="submit"
          >
            {isSubmitting ? '저장 중...' : '저장'}
          </button>
        </>
      }
      isOpen={isOpen}
      onClose={onClose}
      title="이름 수정"
    >
      <form className="flex flex-col gap-4" id={`${idPrefix}-form`} onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold" htmlFor={`${idPrefix}-name`}>
            이름
          </label>
          <input
            className={INPUT_CLASS_NAME}
            data-autofocus
            disabled={isSubmitting}
            id={`${idPrefix}-name`}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </div>
        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- 비밀번호 재설정

function ResetPasswordDialog({
  account,
  isOpen,
  onClose,
  onDone,
}: {
  account: AdminAccount;
  isOpen: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const idPrefix = useId();
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 열 때마다 비운다(비밀번호를 화면에 남기지 않는다).
  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setErrorMessage('');
    }
  }, [isOpen]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
      setErrorMessage(`임시 비밀번호는 ${ADMIN_PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`);
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await resetAdminAccountPassword(account.id, password);
      setPassword('');
      onDone();
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 409) {
        setErrorMessage('내 비밀번호는 헤더의 내 이름 메뉴에서 바꿔 주세요.');
      } else if (error instanceof AdminApiError && error.status === 404) {
        setErrorMessage('계정을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.');
      } else {
        setErrorMessage('비밀번호를 재설정하지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      description={`${account.name} (${account.email})`}
      footer={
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
            form={`${idPrefix}-form`}
            type="submit"
          >
            {isSubmitting ? '재설정 중...' : '재설정'}
          </button>
        </>
      }
      isOpen={isOpen}
      onClose={onClose}
      title="비밀번호 재설정"
    >
      <form className="flex flex-col gap-4" id={`${idPrefix}-form`} onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold" htmlFor={`${idPrefix}-password`}>
            임시 비밀번호
          </label>
          <PasswordInput
            autoComplete="new-password"
            autoFocus
            id={`${idPrefix}-password`}
            onChange={setPassword}
            value={password}
          />
          <p className="text-xs text-[var(--muted)]">
            {ADMIN_PASSWORD_MIN_LENGTH}자 이상으로 입력해 주세요.
          </p>
        </div>
        <p className="rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm leading-6 text-[var(--warning)]">
          이 비밀번호를 당사자에게 따로 전달하세요. 재설정하면 이 계정의 로그인이 모두 끊기고 잠금도
          풀립니다.
        </p>
        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- 서비스 권한

function getServiceSaveErrorMessage(error: unknown): string {
  const status = error instanceof AdminApiError ? error.status : null;

  if (status === 409) {
    return '내 계정에서는 지금 보고 있는 서비스 권한을 뺄 수 없습니다.';
  }

  if (status === 400) {
    return '서비스 권한은 하나 이상 있어야 합니다.';
  }

  if (status === 404) {
    return '계정을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.';
  }

  return '서비스 권한을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

function ServiceAccessCard({
  account,
  isSelf,
  onSaved,
}: {
  account: AdminAccount;
  isSelf: boolean;
  onSaved: (account: AdminAccount) => void;
}) {
  const { service } = useCurrentAdmin();
  const [draft, setDraft] = useState<AdminService[]>(account.services);
  const [errorMessage, setErrorMessage] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isChanged = !sameServices(draft, account.services);

  useEffect(() => {
    setDraft(account.services);
  }, [account.services]);

  async function handleSave() {
    setErrorMessage('');
    setSavedMessage('');
    setIsSaving(true);

    try {
      onSaved(await replaceAdminAccountServices(account.id, draft, service));
      setSavedMessage('서비스 권한을 저장했습니다.');
    } catch (error) {
      setErrorMessage(getServiceSaveErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <GroupHead title="서비스 권한" />
      <section
        aria-label="서비스 권한 바꾸기"
        className={`flex flex-col gap-3 px-5 py-5 md:px-7 ${CARD_CLASS_NAME}`}
      >
        <p className="text-sm text-[var(--muted)]">
          켠 서비스의 백오피스에 로그인할 수 있습니다. 하나 이상 있어야 합니다.
          {isSelf ? ' 내 계정에서는 지금 보고 있는 서비스 권한을 뺄 수 없습니다.' : ''}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ServiceToggle
            disabled={isSaving}
            lockedService={isSelf ? service : null}
            onChange={(next) => {
              setDraft(next);
              setSavedMessage('');
            }}
            value={draft}
          />
          <div className="flex items-center gap-2">
            {isChanged ? (
              <button
                className={SMALL_BUTTON_CLASS_NAME}
                disabled={isSaving}
                onClick={() => {
                  setDraft(account.services);
                  setErrorMessage('');
                }}
                type="button"
              >
                되돌리기
              </button>
            ) : null}
            <button
              className={PRIMARY_BUTTON_CLASS_NAME}
              disabled={!isChanged || isSaving}
              onClick={handleSave}
              type="button"
            >
              {isSaving ? '저장 중...' : '권한 저장'}
            </button>
          </div>
        </div>
        {errorMessage ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {errorMessage}
          </p>
        ) : null}
        {savedMessage ? (
          <output className="block text-sm text-[var(--success)]">{savedMessage}</output>
        ) : null}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- 푸시 알림

/**
 * 관리자별 '푸시 알림' (ADR-0027 6-3, docs/design/web-push.md 4-2). 본인·다른 관리자 같은 화면이다.
 * 그 관리자의 권한 서비스만 스위치로 보이고 누르면 바로 저장한다. 기기를 켜고 끄는 버튼은 두지 않는다
 * (기기는 본인만, 계정 목록 맨 위 카드). 켠 기기 수와 마지막으로 바꾼 사람만 읽기 전용으로 보인다.
 */
function PushServicesCard({
  account,
  onSaved,
}: {
  account: AdminAccount;
  onSaved: (account: AdminAccount) => void;
}) {
  const descriptionId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);

  // 맨 위 카드의 '내 계정에서 켜기'(#push)로 오면, 계정을 불러온 뒤 이 카드로 내려간다.
  useEffect(() => {
    if (window.location.hash === '#push') {
      anchorRef.current?.scrollIntoView({ block: 'start' });
    }
  }, []);

  return (
    <>
      {/* 맨 위 카드의 '내 계정에서 켜기' 링크(…/accounts/{id}#push)가 가리키는 고정 이름이다. 한 화면에 하나만 그린다. */}
      {/* biome-ignore lint/correctness/useUniqueElementIds: URL 조각(#push)으로 가리키는 고정 id */}
      <div className="scroll-mt-20" id="push" ref={anchorRef} />
      <GroupHead title="푸시 알림" />
      <section
        aria-labelledby={descriptionId}
        className={`flex flex-col gap-3 px-5 py-5 md:px-7 ${CARD_CLASS_NAME}`}
      >
        <p className="text-sm text-[var(--muted)]" id={descriptionId}>
          켠 서비스의 알림이 이 관리자가 푸시를 켠 기기로 가요. 바꾸면 바로 저장돼요.
        </p>
        <div className="md:max-w-md">
          <PushServiceSwitches
            labelledBy={descriptionId}
            onToggle={async (service, enabled) => {
              onSaved(await setAdminAccountPushService(account.id, service, enabled));
            }}
            services={account.services}
            value={account.pushServices}
          />
        </div>
        <div className="flex flex-col gap-1 text-xs leading-relaxed text-[var(--muted)]">
          <p>
            {account.pushDeviceCount > 0
              ? `푸시 켠 기기 ${account.pushDeviceCount}대`
              : '아직 푸시를 켠 기기가 없어요. 설정을 켜도 받을 기기가 없어요.'}
          </p>
          {account.pushUpdatedAt ? (
            <p>
              마지막 변경: {account.pushUpdatedBy?.name ?? '삭제된 계정'} ·{' '}
              <time className="tabular-nums" dateTime={account.pushUpdatedAt}>
                {formatChangedAt(account.pushUpdatedAt)}
              </time>
            </p>
          ) : null}
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- 상세

function AccountBody({
  account,
  replace,
}: {
  account: AdminAccount;
  replace: (next: AdminAccount) => void;
}) {
  const router = useRouter();
  const { admin, refresh, service } = useCurrentAdmin();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState('');
  const isSelf = account.id === admin.id;
  const closeDialog = () => setDialog(null);

  // 내 계정을 바꾸면 헤더 이름·권한도 다시 불러온다.
  function handleSaved(next: AdminAccount) {
    replace(next);

    if (isSelf) {
      void refresh();
    }
  }

  return (
    <article>
      <PageHead
        controlsClassName="flex w-full flex-wrap items-center gap-2 sm:w-auto"
        meta={
          <HeadMeta>
            계정
            <span className="text-[var(--foreground)]">{account.email}</span>
            {isSelf ? <SelfTag /> : null}
            <AccountLockBadge locked={account.locked} />
          </HeadMeta>
        }
        title={account.name}
      >
        <button
          className={SECONDARY_BUTTON_CLASS_NAME}
          onClick={() => setDialog('rename')}
          type="button"
        >
          수정
        </button>
        {/* 내 비밀번호는 현재 비밀번호를 확인하는 '내 비밀번호 바꾸기'로만 바꾼다. */}
        {isSelf ? null : (
          <button
            className={SECONDARY_BUTTON_CLASS_NAME}
            onClick={() => setDialog('password')}
            type="button"
          >
            비밀번호 재설정
          </button>
        )}
        {account.locked ? (
          <button
            className={SECONDARY_BUTTON_CLASS_NAME}
            onClick={() => setDialog('unlock')}
            type="button"
          >
            잠금 풀기
          </button>
        ) : null}
        {isSelf ? null : (
          <button
            className={DANGER_BUTTON_CLASS_NAME}
            onClick={() => setDialog('delete')}
            type="button"
          >
            삭제
          </button>
        )}
      </PageHead>

      {notice ? (
        <output className="block mb-3 rounded-xl bg-[var(--success-soft)] px-4 py-3 text-sm text-[var(--success)]">
          {notice}
        </output>
      ) : null}

      <InfoSheet label="계정 정보">
        <InfoGroup title="계정">
          <InfoItem label="이름">{account.name}</InfoItem>
          <InfoItem className="col-span-2" label="이메일">
            <span className="break-all">{account.email}</span>
          </InfoItem>
          <InfoItem label="만든 날짜">
            <span className="tabular-nums">{formatAccountDate(account.createdAt)}</span>
          </InfoItem>
        </InfoGroup>
        <InfoGroup title="권한·상태">
          <InfoItem className="col-span-2" label="서비스 권한">
            <AccountServiceTags services={account.services} />
          </InfoItem>
          <InfoItem label="상태">
            <AccountLockBadge locked={account.locked} />
          </InfoItem>
        </InfoGroup>
      </InfoSheet>

      <ServiceAccessCard account={account} isSelf={isSelf} onSaved={handleSaved} />
      <PushServicesCard account={account} onSaved={handleSaved} />

      <RenameDialog
        account={account}
        isOpen={dialog === 'rename'}
        onClose={closeDialog}
        onSaved={(next) => {
          handleSaved(next);
          closeDialog();
        }}
      />
      <ResetPasswordDialog
        account={account}
        isOpen={dialog === 'password'}
        onClose={closeDialog}
        onDone={() => {
          closeDialog();
          replace({ ...account, locked: false });
          setNotice('비밀번호를 재설정했습니다. 새 비밀번호를 당사자에게 따로 전달하세요.');
        }}
      />
      <ConfirmDialog
        confirmLabel="잠금 풀기"
        getErrorMessage={(error) =>
          error instanceof AdminApiError && error.status === 404
            ? '계정을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.'
            : '잠금을 풀지 못했습니다. 잠시 후 다시 시도해 주세요.'
        }
        isOpen={dialog === 'unlock'}
        message={`${account.name} 계정의 로그인 잠금을 풉니다. 바로 다시 로그인할 수 있습니다.`}
        onClose={closeDialog}
        onConfirm={async () => {
          replace(await unlockAdminAccount(account.id));
          closeDialog();
        }}
        pendingLabel="푸는 중..."
        title="잠금 풀기"
      />
      <DeleteConfirmDialog
        conflictMessage="내 계정은 삭제할 수 없습니다."
        isOpen={dialog === 'delete'}
        message={
          <>
            <strong>
              {account.name} ({account.email})
            </strong>{' '}
            계정을 삭제합니다. 이 계정의 로그인도 모두 끊깁니다.{' '}
            <span className="text-[var(--error)]">되돌릴 수 없습니다.</span>
          </>
        }
        notFoundMessage="이미 삭제된 계정입니다."
        onClose={closeDialog}
        onConfirm={async () => {
          await deleteAdminAccount(account.id);
          closeDialog();
          router.push(accountsPath(service));
        }}
        title="계정 삭제"
      />
    </article>
  );
}

export function AdminAccountDetailView({ id }: { id: string }) {
  return (
    <DataLoader load={getAdminAccount} loadKey={id} noun="계정">
      {(account, replace) => <AccountBody account={account} replace={replace} />}
    </DataLoader>
  );
}
