import type { ReactNode } from 'react';

type PageHeadProps = {
  title: string;
  lead?: ReactNode;
  /** 위에 사진이 있으면 헤더 높이만큼 띄우지 않는다 */
  afterPhoto?: boolean;
};

/** 페이지 제목 머리 (산세리프 20px, 2026-12-17 변경) */
export function PageHead({ title, lead, afterPhoto = false }: PageHeadProps) {
  const top = afterPhoto ? 'pt-10' : 'pt-[calc(var(--header-h)+40px)]';
  return (
    <div className={`px-(--gutter) pb-8 ${top}`}>
      <h1 className="text-[20px] leading-tight">{title}</h1>
      {lead ? <p className="mt-2 max-w-[32em] text-muted">{lead}</p> : null}
    </div>
  );
}
