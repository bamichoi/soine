import Link from 'next/link';
import { OUTLINE_BUTTON } from '@/components/button-styles';

export default function NotFound() {
  return (
    <div className="px-(--gutter) pt-[calc(var(--header-h)+40px)] pb-20">
      <h1 className="text-[20px] leading-tight">Not found</h1>
      <p className="mt-2 mb-6 text-muted">찾는 페이지가 없어요.</p>
      <Link href="/" className={OUTLINE_BUTTON}>
        홈으로
      </Link>
    </div>
  );
}
