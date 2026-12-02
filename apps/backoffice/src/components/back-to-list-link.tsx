'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/icon';
import { FOCUS_CLASS_NAME } from '@/lib/ui';

type BackToListLinkProps = {
  href: string;
  /** false면 지금 주소의 값을 목록 주소에 붙이지 않는다 (목록 조건이 아닌 값을 쓰는 화면) */
  keepQuery?: boolean;
  /** 링크 글자(기본 "목록으로") */
  label?: string;
};

// 목록에서 넘어올 때 붙여 온 검색·정렬 조건을 그대로 목록 주소에 돌려준다.
// 모바일 전용: 넓은 화면은 사이드 메뉴로 목록에 돌아간다.
export function BackToListLink({
  href,
  keepQuery = true,
  label = '목록으로',
}: BackToListLinkProps) {
  const searchParams = useSearchParams();
  const query = keepQuery ? searchParams.toString() : '';

  return (
    <Link
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)] md:hidden ${FOCUS_CLASS_NAME}`}
      href={query ? `${href}?${query}` : href}
    >
      <Icon className="size-4" name="arrow-left" />
      {label}
    </Link>
  );
}
