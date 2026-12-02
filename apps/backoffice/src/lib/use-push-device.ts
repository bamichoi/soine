'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkPushDevice,
  disablePushOnThisDevice,
  enablePushOnThisDevice,
  type PushDeviceState,
} from '@/lib/admin-push';

// 헤더 내 이름 메뉴·모바일 서랍의 '이 기기 푸시 알림' 스위치 상태 (ADR-0027 6-3, docs/design/web-push.md 3절).
// 로그인한 본인의 이 기기 구독만 다룬다. 받을 서비스(관리자별)는 계정 상세에서 바꾼다.
// active일 때(메뉴·서랍이 열렸을 때)만 확인하고, 열려 있는 동안 화면에 돌아오면(차단을 풀고 온 경우 등) 다시 확인한다.

export type PushToggleError = 'dismissed' | 'limit' | 'enable-failed' | 'disable-failed';

export function usePushDevice(active: boolean) {
  const [device, setDevice] = useState<PushDeviceState>({ kind: 'checking' });
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<PushToggleError | null>(null);
  // 켜기 누름 안에서 바로 권한을 묻도록 공개키를 미리 받아 둔다(사파리).
  const [publicKey, setPublicKey] = useState<string | null>(null);
  // refresh(창 focus 등)가 바꾸는 중인지 알도록 state와 같은 값을 ref에도 둔다.
  const busyRef = useRef(false);

  function startBusy(next: boolean) {
    busyRef.current = next;
    setIsBusy(next);
  }

  const refresh = useCallback(async () => {
    // 바꾸는 중에는 상태를 다시 읽지 않는다(허용 창이 닫히며 focus가 와도 덮어쓰지 않게).
    if (busyRef.current) {
      return;
    }

    const checked = await checkPushDevice();

    if (busyRef.current) {
      return;
    }

    setPublicKey(checked.publicKey);
    setDevice(checked.device);
  }, []);

  useEffect(() => {
    if (!active) {
      return;
    }

    setError(null);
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
  }, [active, refresh]);

  async function enable(key: string) {
    setError(null);
    startBusy(true);

    // 권한 묻기는 이 누름 처리 안에서 맨 먼저 한다(enablePushOnThisDevice 첫 줄, 사파리).
    const result = await enablePushOnThisDevice(key);

    startBusy(false);

    switch (result.kind) {
      case 'on':
        setDevice(result.device);
        break;
      case 'blocked':
        setDevice({ kind: 'blocked' });
        break;
      case 'dismissed':
        setError('dismissed');
        break;
      case 'limit':
        setError('limit');
        break;
      default:
        setError('enable-failed');
    }
  }

  async function disable(endpoint: string) {
    setError(null);
    startBusy(true);

    try {
      await disablePushOnThisDevice(endpoint);
      setDevice({ kind: 'off' });
    } catch {
      setError('disable-failed');
    } finally {
      startBusy(false);
    }
  }

  /** 켜짐↔꺼짐. 그 밖의 상태나 바꾸는 중에는 아무것도 하지 않는다. */
  function toggle() {
    if (busyRef.current) {
      return;
    }

    if (device.kind === 'on') {
      void disable(device.endpoint);
    } else if (device.kind === 'off' && publicKey) {
      void enable(publicKey);
    }
  }

  const canToggle =
    !isBusy && (device.kind === 'on' || (device.kind === 'off' && publicKey !== null));

  return { canToggle, device, error, isBusy, toggle };
}
