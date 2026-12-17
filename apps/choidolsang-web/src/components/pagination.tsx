import Link from 'next/link';
import { Icon, type IconName } from './icon';

type PaginationProps = {
  /** 쪽 주소를 만드는 기준 경로 (예: /archive). 1쪽은 ?page 없이 간다 */
  basePath: string;
  page: number;
  totalPages: number;
};

const BOX = 'flex size-[30px] items-center justify-center';

function pageHref(basePath: string, page: number): string {
  return page === 1 ? basePath : `${basePath}?page=${page}`;
}

type ArrowProps = {
  basePath: string;
  target: number;
  disabled: boolean;
  icon: IconName;
  label: string;
};

function Arrow({ basePath, target, disabled, icon, label }: ArrowProps) {
  if (disabled) {
    return (
      <span aria-hidden="true" className={BOX}>
        <Icon name={icon} className="size-4" />
      </span>
    );
  }
  return (
    <Link href={pageHref(basePath, target)} aria-label={label} className={BOX}>
      <Icon name={icon} className="size-4" />
    </Link>
  );
}

/** 참고 사이트 쪽 나눔 (명세 10-6): 처음·이전·번호·다음·끝, 30px 칸, 간격 5px, 지금 쪽은 밑줄 */
export function Pagination({ basePath, page, totalPages }: PaginationProps) {
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1);
  const atStart = page === 1;
  const atEnd = page === totalPages;
  return (
    <nav aria-label="쪽 이동" className="my-[60px] flex justify-center gap-[5px] px-(--gutter)">
      <Arrow basePath={basePath} target={1} disabled={atStart} icon="page-first" label="첫 쪽" />
      <Arrow
        basePath={basePath}
        target={page - 1}
        disabled={atStart}
        icon="page-prev"
        label="이전 쪽"
      />
      {pages.map((n) =>
        n === page ? (
          <span key={n} aria-current="page" className={`${BOX} text-[12px] underline`}>
            {n}
          </span>
        ) : (
          <Link key={n} href={pageHref(basePath, n)} className={`${BOX} text-[12px] text-black/40`}>
            {n}
          </Link>
        ),
      )}
      <Arrow
        basePath={basePath}
        target={page + 1}
        disabled={atEnd}
        icon="page-next"
        label="다음 쪽"
      />
      <Arrow
        basePath={basePath}
        target={totalPages}
        disabled={atEnd}
        icon="page-last"
        label="마지막 쪽"
      />
    </nav>
  );
}
