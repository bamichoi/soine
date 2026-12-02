'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/icon';
import { accountsPath, getAdminAccount } from '@/lib/admin-accounts-api';
import { ADMIN_SERVICE_LABELS, AdminApiError, type AdminService } from '@/lib/admin-auth-api';
import {
  checkPushDevice,
  disablePushOnThisDevice,
  enablePushOnThisDevice,
  type PushDeviceState,
  sendPushTest,
} from '@/lib/admin-push';
import { formatPushTime, hasRecentFailure, pickResultLine } from '@/lib/admin-push-state';
import { useCurrentAdmin } from '@/lib/current-admin';
import {
  DANGER_BUTTON_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  HERO_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  ROW_ACTION_BUTTON_CLASS_NAME,
  ROW_ACTION_ICON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 계정 페이지 맨 위 '이 기기 푸시 알림' 카드 (ADR-0027 6-3, docs/design/web-push.md 3절).
// 로그인한 본인의 이 기기 구독만 다룬다. 받을 서비스(관리자별)는 아래 목록·상세에서 바꾼다.
// 상태는 열 때, 화면에 다시 돌아올 때(차단을 풀고 온 경우 등) 다시 판단한다.

const TEST_COOLDOWN_MS = 10 * 1000;

type Busy = 'enabling' | 'testing' | 'disabling' | null;

/** 버튼 결과 한 줄 */
type Feedback = { tone: 'muted' | 'brand' | 'error' | 'error-box'; text: string } | null;

const FEEDBACK_CLASS_NAMES = {
  brand: 'text-[var(--brand)]',
  error: 'text-[var(--error)]',
  muted: 'text-[var(--muted)]',
} as const;

const STRONG_CLASS_NAME = 'font-semibold text-[var(--foreground)]';

// ---------------------------------------------------------------- 결과 줄

function ResultLine({
  device,
  myServices,
  service,
  adminId,
}: {
  device: PushDeviceState;
  myServices: AdminService[] | null;
  service: AdminService;
  adminId: string;
}) {
  const line = pickResultLine(
    device.kind,
    myServices ? myServices.map((item) => ADMIN_SERVICE_LABELS[item]) : null,
  );

  if (line.kind === 'checking') {
    return (
      <div className="mt-4 rounded-2xl bg-[var(--background)] px-4 py-3.5">
        <output aria-live="polite" className="block text-sm text-[var(--muted)]">
          확인하고 있어요.
        </output>
      </div>
    );
  }

  const look: Record<
    Exclude<typeof line.kind, 'checking'>,
    { icon: IconName; box: string; dot: string }
  > = {
    'device-off': {
      box: 'bg-[var(--background)]',
      dot: 'text-[var(--muted)]',
      icon: 'bell-off',
    },
    'device-on': { box: 'bg-[var(--background)]', dot: 'text-[var(--muted)]', icon: 'bell' },
    'no-services': {
      box: 'bg-[var(--warning-soft)]',
      dot: 'text-[var(--warning)]',
      icon: 'bell-off',
    },
    receiving: {
      box: 'bg-[var(--success-soft)]',
      dot: 'text-[var(--success)]',
      icon: 'check',
    },
  };
  const { box, dot, icon } = look[line.kind];
  const text =
    line.kind === 'receiving'
      ? `이 기기로 ${line.services.join('·')} 알림이 와요`
      : line.kind === 'no-services'
        ? '내 받을 서비스가 모두 꺼져 있어 알림이 오지 않아요'
        : line.kind === 'device-on'
          ? '이 기기는 켜져 있어요'
          : '이 기기로는 알림이 오지 않아요';

  return (
    <div
      className={`mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-3.5 ${box}`}
    >
      <span
        aria-hidden="true"
        className={`grid size-9 shrink-0 place-items-center rounded-full bg-[var(--surface)] ${dot}`}
      >
        <Icon className="size-[18px]" name={icon} />
      </span>
      <output aria-live="polite" className="block min-w-0 flex-1 text-[15px] font-bold break-keep">
        {text}
      </output>
      {line.kind === 'no-services' ? (
        <Link
          className={`${ROW_ACTION_BUTTON_CLASS_NAME} ml-12 md:ml-0`}
          href={accountsPath(service, `/${adminId}#push`)}
        >
          내 계정에서 켜기
          <Icon className={ROW_ACTION_ICON_CLASS_NAME} name="chevron-right" />
        </Link>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- 상태별 글

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-3 text-sm leading-relaxed break-keep">
      {items.map((item, index) => (
        // 고정된 안내 문장 목록이라 순서를 key로 쓴다.
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed-order guide items.
        <li className="guide-bullet" key={index}>
          {item}
        </li>
      ))}
    </ul>
  );
}

function IosInstallSteps() {
  return (
    <>
      <ol className="guide-steps mt-3 text-sm leading-relaxed break-keep">
        <li className="guide-step">
          Safari 아래쪽 공유 버튼 <Icon className="inline-block size-4 align-[-3px]" name="share" />
          <span className="sr-only">공유</span>을 눌러요.
        </li>
        <li className="guide-step">
          <span className={STRONG_CLASS_NAME}>홈 화면에 추가</span>를 골라요.
        </li>
        <li className="guide-step">
          홈 화면의 <span className={STRONG_CLASS_NAME}>소이네</span>로 열고 다시 로그인해요.
        </li>
        <li className="guide-step">
          계정 화면에서 <span className={STRONG_CLASS_NAME}>이 기기에서 푸시 받기</span>를 눌러요.
        </li>
      </ol>
      <p className="mt-3 text-xs text-[var(--muted)]/70">
        iOS 16.4 이상에서 돼요. 홈 화면 앱은 Safari와 로그인이 따로예요.
      </p>
    </>
  );
}

function describeDevice(
  device: PushDeviceState,
  now: Date,
): {
  title: string;
  description: ReactNode;
  extra?: ReactNode;
} | null {
  switch (device.kind) {
    case 'ios-install':
      return {
        description: '아이폰은 홈 화면에 추가한 앱에서만 푸시가 와요.',
        extra: <IosInstallSteps />,
        title: '홈 화면에 추가해야 받을 수 있어요',
      };
    case 'unsupported':
      return {
        description: '크롬, 엣지, 사파리 최신 버전에서 열어 주세요.',
        title: '이 브라우저는 푸시를 지원하지 않아요',
      };
    case 'unavailable':
      return {
        description: '서버 준비가 끝나지 않았어요. 관리자에게 알려 주세요.',
        title: '아직 푸시를 쓸 수 없어요',
      };
    case 'blocked':
      return {
        description: '허용으로 바꾼 뒤 이 화면으로 돌아오세요.',
        extra: (
          <Bullets
            items={[
              <>
                <span className={STRONG_CLASS_NAME}>컴퓨터</span> 주소창 왼쪽 사이트 정보 버튼 →
                알림 → 허용
              </>,
              <>
                <span className={STRONG_CLASS_NAME}>휴대폰</span> 설정 → 알림 → 브라우저(또는
                소이네) → 허용
              </>,
            ]}
          />
        ),
        title: '알림이 차단되어 있어요',
      };
    case 'off':
      return {
        description: '켜면 내가 받는 서비스 알림이 이 기기로 와요.',
        extra: (
          <Bullets
            items={[
              '10분마다 확인해서 보내요. 밤 10시~아침 8시에 생긴 알림은 아침 8시에 보내요.',
              '잠금 화면에도 보여서, 고객 이름 없이 예약·케이스 번호만 나와요.',
              ...(typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'default'
                ? [
                    <>
                      버튼을 누르면 브라우저가 알림을 허용할지 물어요.{' '}
                      <span className={STRONG_CLASS_NAME}>허용</span>을 눌러 주세요.
                    </>,
                  ]
                : []),
            ]}
          />
        ),
        title: '이 기기는 꺼져 있어요',
      };
    case 'on': {
      const { lastSuccessAt, lastFailureAt } = device.state;

      return {
        description: hasRecentFailure(lastSuccessAt, lastFailureAt) ? (
          <span className="text-[var(--warning)]">
            최근에 보내지 못했어요. 시험 알림으로 확인해 주세요.
          </span>
        ) : lastSuccessAt ? (
          <>
            마지막으로 보낸 알림{' '}
            <time dateTime={lastSuccessAt}>{formatPushTime(lastSuccessAt, now)}</time>
          </>
        ) : (
          '아직 보낸 알림이 없어요.'
        ),
        title: '이 기기는 켜져 있어요',
      };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- 기기 칸

function DeviceButtons({
  device,
  busy,
  canEnable,
  isTestCoolingDown,
  onEnable,
  onTest,
  onDisable,
}: DeviceBlockProps) {
  if (device.kind === 'off') {
    return (
      <div className="mt-4 grid grid-cols-2 gap-2 md:mt-0 md:flex md:shrink-0">
        <button
          className={`${PRIMARY_BUTTON_CLASS_NAME} col-span-2`}
          disabled={busy !== null || !canEnable}
          onClick={onEnable}
          type="button"
        >
          {busy === 'enabling' ? '켜는 중...' : '이 기기에서 푸시 받기'}
        </button>
      </div>
    );
  }

  if (device.kind !== 'on') {
    return null;
  }

  return (
    <div className="mt-4 grid grid-cols-2 gap-2 md:mt-0 md:flex md:shrink-0">
      <button
        className={`${SECONDARY_BUTTON_CLASS_NAME} gap-1.5`}
        disabled={busy !== null || isTestCoolingDown}
        onClick={() => onTest(device.endpoint)}
        type="button"
      >
        <Icon className="size-4" name="bell" />
        {busy === 'testing' ? '보내는 중...' : '시험 알림 보내기'}
      </button>
      <button
        className={DANGER_BUTTON_CLASS_NAME}
        disabled={busy !== null}
        onClick={() => onDisable(device.endpoint)}
        type="button"
      >
        {busy === 'disabling' ? '끄는 중...' : '이 기기에서 끄기'}
      </button>
    </div>
  );
}

type DeviceBlockProps = {
  device: PushDeviceState;
  busy: Busy;
  /** 공개키를 받아 두었는지(켜기 버튼 누름 안에서 바로 권한을 묻기 위해) */
  canEnable: boolean;
  isTestCoolingDown: boolean;
  onEnable: () => void;
  onTest: (endpoint: string) => void;
  onDisable: (endpoint: string) => void;
  onRetry: () => void;
};

/** 기기 칸: 왼쪽 상태·안내 글, 오른쪽 버튼(좁은 화면은 글 아래 2칸) */
function DeviceBlock(props: DeviceBlockProps) {
  const { device, onRetry } = props;

  if (device.kind === 'load-error') {
    return (
      <div className="mt-5">
        <p className={ERROR_BOX_CLASS_NAME} role="alert">
          {device.loggedOut
            ? '로그인이 끝났어요. 다시 로그인해 주세요.'
            : '이 기기 상태를 확인하지 못했어요.'}
        </p>
        {device.loggedOut ? null : (
          <div className="mt-2">
            <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
              다시 시도
            </button>
          </div>
        )}
      </div>
    );
  }

  // 확인 중에는 위 결과 줄이 '확인하고 있어요.'를 말한다.
  const details = describeDevice(device, new Date());

  if (!details) {
    return null;
  }

  return (
    <div className="mt-5 md:flex md:items-start md:justify-between md:gap-6">
      <div className="min-w-0 md:max-w-xl">
        <p className="text-[15px] font-semibold">{details.title}</p>
        <p className="mt-0.5 text-sm leading-relaxed break-keep text-[var(--muted)]">
          {details.description}
        </p>
        {details.extra}
      </div>
      <DeviceButtons {...props} />
    </div>
  );
}

function FeedbackLine({ feedback }: { feedback: Feedback }) {
  if (!feedback) {
    return null;
  }

  return feedback.tone === 'error-box' ? (
    <p className={`mt-3 ${ERROR_BOX_CLASS_NAME}`} role="alert">
      {feedback.text}
    </p>
  ) : (
    <output className={`mt-3 block text-sm ${FEEDBACK_CLASS_NAMES[feedback.tone]}`}>
      {feedback.text}
    </output>
  );
}

// ---------------------------------------------------------------- 카드

export function PushDeviceCard() {
  const { admin, service } = useCurrentAdmin();
  const titleId = useId();
  const [device, setDevice] = useState<PushDeviceState>({ kind: 'checking' });
  const [myServices, setMyServices] = useState<AdminService[] | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [isTestCoolingDown, setIsTestCoolingDown] = useState(false);
  const publicKeyRef = useRef<string | null>(null);
  // refresh(창 focus 등)가 버튼 처리 중인지 알도록 state와 같은 값을 ref에도 둔다.
  const busyRef = useRef<Busy>(null);

  function startBusy(next: Busy) {
    busyRef.current = next;
    setBusy(next);
  }

  const refresh = useCallback(async () => {
    // 버튼 처리 중에는 상태를 다시 읽지 않는다(허용 창이 닫히며 focus가 와도 덮어쓰지 않게).
    if (busyRef.current) {
      return;
    }

    const [checked, account] = await Promise.all([
      checkPushDevice(),
      getAdminAccount(admin.id).catch(() => null),
    ]);

    if (busyRef.current) {
      return;
    }

    publicKeyRef.current = checked.publicKey;
    setDevice(checked.device);
    setMyServices(account ? account.pushServices : null);
  }, [admin.id]);

  useEffect(() => {
    void refresh();

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    const handleFocus = () => void refresh();

    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!isTestCoolingDown) {
      return;
    }

    const timer = window.setTimeout(() => setIsTestCoolingDown(false), TEST_COOLDOWN_MS);
    return () => window.clearTimeout(timer);
  }, [isTestCoolingDown]);

  async function handleEnable() {
    const publicKey = publicKeyRef.current;

    if (!publicKey) {
      return;
    }

    setFeedback(null);
    startBusy('enabling');

    // 권한 묻기는 이 누름 처리 안에서 맨 먼저 한다(enablePushOnThisDevice 첫 줄, 사파리).
    const result = await enablePushOnThisDevice(publicKey);

    startBusy(null);

    switch (result.kind) {
      case 'on':
        setDevice(result.device);
        setFeedback({ text: '켜졌어요. 시험 알림을 보내 볼까요?', tone: 'brand' });
        break;
      case 'blocked':
        setDevice({ kind: 'blocked' });
        break;
      case 'dismissed':
        setFeedback({
          text: '허용하지 않아서 켜지 않았어요. 다시 누르면 다시 물어요.',
          tone: 'muted',
        });
        break;
      case 'limit':
        setFeedback({
          text: '기기는 10대까지 켤 수 있어요. 안 쓰는 기기에서 꺼 주세요.',
          tone: 'error-box',
        });
        break;
      default:
        setFeedback({ text: '켜지 못했어요. 잠시 뒤에 다시 눌러 주세요.', tone: 'error-box' });
    }
  }

  async function handleTest(endpoint: string) {
    setFeedback(null);
    startBusy('testing');

    try {
      await sendPushTest(endpoint);
      setIsTestCoolingDown(true);
      setFeedback({
        text: '시험 알림을 보냈어요. 몇 초 안에 오지 않으면 휴대폰 알림 설정을 확인해 주세요.',
        tone: 'muted',
      });
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 429) {
        setFeedback({ text: '잠시 뒤에 다시 눌러 주세요.', tone: 'muted' });
      } else if (error instanceof AdminApiError && error.status === 404) {
        // 서버에서 이 기기 구독이 지워졌다(다른 관리자가 이 기기에서 켰거나 푸시 서비스가 버림).
        setDevice({ kind: 'off' });
      } else {
        setFeedback({ text: '보내지 못했어요. 잠시 뒤에 다시 눌러 주세요.', tone: 'error' });
      }
    } finally {
      startBusy(null);
    }
  }

  async function handleDisable(endpoint: string) {
    setFeedback(null);
    startBusy('disabling');

    try {
      await disablePushOnThisDevice(endpoint);
      setDevice({ kind: 'off' });
    } catch {
      setFeedback({ text: '끄지 못했어요. 잠시 뒤에 다시 눌러 주세요.', tone: 'error' });
    } finally {
      startBusy(null);
    }
  }

  return (
    <section aria-labelledby={titleId} className={`${HERO_CLASS_NAME} mb-7 max-w-4xl`}>
      <h2 className="text-[17px] font-extrabold" id={titleId}>
        이 기기 푸시 알림
      </h2>
      <ResultLine adminId={admin.id} device={device} myServices={myServices} service={service} />

      <DeviceBlock
        busy={busy}
        canEnable={publicKeyRef.current !== null}
        device={device}
        isTestCoolingDown={isTestCoolingDown}
        onDisable={(endpoint) => void handleDisable(endpoint)}
        onEnable={() => void handleEnable()}
        onRetry={() => {
          setDevice({ kind: 'checking' });
          void refresh();
        }}
        onTest={(endpoint) => void handleTest(endpoint)}
      />

      <FeedbackLine feedback={feedback} />
      {device.kind === 'on' ? (
        <p className="mt-4 text-xs leading-relaxed text-[var(--muted)]/70">
          로그아웃해도 이 기기로 푸시가 와요. 여럿이 쓰는 기기라면 끄고 로그아웃하세요.
        </p>
      ) : null}
    </section>
  );
}
