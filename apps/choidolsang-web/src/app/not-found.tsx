import Link from 'next/link';
import { OUTLINE_BUTTON } from '@/components/button-styles';
import { PageHead } from '@/components/page-head';

export default function NotFound() {
  return (
    <div className="pb-20">
      <PageHead title="Not found" />
      <div className="px-(--gutter)">
        <p className="mb-6 text-muted">찾는 페이지가 없어요.</p>
        <Link href="/" className={OUTLINE_BUTTON}>
          홈으로
        </Link>
      </div>
    </div>
  );
}
