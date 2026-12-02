'use client';

import { useEffect, useState } from 'react';
import type { AdminService } from '@/lib/admin-auth-api';
import { getAgentMe } from '@/lib/agent-api';

/**
 * /me의 범위에 follow_ups.write가 있는지(ADR-0023 9, 디자인 2절).
 * 없으면 [평가 시작] 버튼들을 그리지 않는다. /me를 못 읽으면 보인다(누르면 403 문구). 화면 표시용일 뿐
 * 권한 경계가 아니다(단델리온이 키 범위로 막고, soine 백엔드는 세션 가드로 막는다).
 */
export function useFollowUpWriteScope(service: AdminService): 'loading' | 'allowed' | 'denied' {
  const [state, setState] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    let alive = true;

    getAgentMe(service)
      .then((me) => {
        if (alive) {
          setState(
            Array.isArray(me.scopes) && !me.scopes.includes('follow_ups.write')
              ? 'denied'
              : 'allowed',
          );
        }
      })
      .catch(() => {
        if (alive) {
          setState('allowed');
        }
      });

    return () => {
      alive = false;
    };
  }, [service]);

  return state;
}
