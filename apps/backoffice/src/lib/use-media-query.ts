'use client';

import { useCallback, useSyncExternalStore } from 'react';

// 화면 조건(matchMedia) 구독. 서버 그림에서는 false로 본다.

function subscribe(query: string, onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function useMediaQuery(query: string): boolean {
  const subscribeQuery = useCallback((onChange: () => void) => subscribe(query, onChange), [query]);

  return useSyncExternalStore(
    subscribeQuery,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** 터치 기기(Enter = 줄바꿈, 포커스를 옮기지 않음) */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';
/** 768 미만(모바일 배치) */
export const MOBILE_QUERY = '(max-width: 767px)';
