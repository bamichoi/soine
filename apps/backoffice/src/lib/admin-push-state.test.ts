import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  base64UrlToBytes,
  formatChangedAt,
  isIosDevice,
  isSameServerKey,
  type PushEnvironment,
  pickEnvironmentKind,
} from './admin-push-state.ts';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function environment(overrides: Partial<PushEnvironment> = {}): PushEnvironment {
  return {
    hasNotification: true,
    hasPushManager: true,
    hasServiceWorker: true,
    isStandalone: false,
    maxTouchPoints: 0,
    permission: 'default',
    platform: 'MacIntel',
    userAgent: CHROME_UA,
    ...overrides,
  };
}

describe('이 기기 상태 판단', () => {
  test('아이폰·아이패드(데스크톱 모드 포함)를 알아본다', () => {
    assert.equal(isIosDevice(environment({ platform: 'iPhone', userAgent: IPHONE_UA })), true);
    assert.equal(isIosDevice(environment({ maxTouchPoints: 5 })), true);
    assert.equal(isIosDevice(environment()), false);
  });

  test('아이폰 Safari(홈 화면 앱 아님)는 지원 안 함보다 먼저 홈 화면 안내를 보인다', () => {
    const safari = environment({
      hasPushManager: false,
      platform: 'iPhone',
      userAgent: IPHONE_UA,
    });

    assert.equal(pickEnvironmentKind(safari), 'ios-install');
    assert.equal(
      pickEnvironmentKind({ ...safari, hasPushManager: true, isStandalone: true }),
      null,
    );
  });

  test('서비스 워커·PushManager·Notification 중 하나라도 없으면 지원 안 함', () => {
    assert.equal(pickEnvironmentKind(environment({ hasServiceWorker: false })), 'unsupported');
    assert.equal(pickEnvironmentKind(environment({ hasPushManager: false })), 'unsupported');
    assert.equal(pickEnvironmentKind(environment({ hasNotification: false })), 'unsupported');
    assert.equal(pickEnvironmentKind(environment()), null);
  });
});

describe('공개키 비교', () => {
  const publicKey = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 9)]).toString('base64url');

  test('base64url을 바이트로 바꾼다', () => {
    assert.deepEqual(Array.from(base64UrlToBytes('AQID')), [1, 2, 3]);
    assert.equal(base64UrlToBytes(publicKey).length, 65);
  });

  test('브라우저 구독의 키가 서버 공개키와 같을 때만 같다고 본다', () => {
    const same = base64UrlToBytes(publicKey).buffer;
    const other = new Uint8Array(65).fill(1).buffer;

    assert.equal(isSameServerKey(same, publicKey), true);
    assert.equal(isSameServerKey(other, publicKey), false);
    assert.equal(isSameServerKey(null, publicKey), false);
  });
});

describe('시각 표시', () => {
  test('마지막 변경 시각은 YYYY.MM.DD HH:mm', () => {
    assert.equal(formatChangedAt('2026-12-02T06:10:00.000Z'), '2026.12.02 15:10');
  });
});
