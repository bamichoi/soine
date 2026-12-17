import type { ReactNode } from 'react';

type PageHeadProps = {
  title: string;
  lead?: ReactNode;
  /** 위에 사진이 있으면 헤더 높이만큼 띄우지 않는다 */
  afterPhoto?: boolean;
};

/** 페이지 제목 머리 (세리프 40~72px) */
export function PageHead({ title, lead, afterPhoto = false }: PageHeadProps) {
  const top = afterPhoto ? 'pt-16' : 'pt-[calc(var(--header-h)+64px)]';
  return (
    <div className={`px-(--gutter) pb-10 ${top}`}>
      <h1 className="font-serif text-[clamp(40px,7vw,72px)] leading-none">{title}</h1>
      {lead ? <p className="mt-4 max-w-[32em] text-muted">{lead}</p> : null}
    </div>
  );
}
