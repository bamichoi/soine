import Link from 'next/link';
import { OUTLINE_BUTTON } from '@/components/button-styles';

export default function NotFound() {
  return (
    <div className="px-(--gutter) pt-[calc(var(--header-h)+64px)] pb-30">
      <h1 className="font-serif text-[clamp(40px,7vw,72px)] leading-none">Not found</h1>
      <p className="mt-4 mb-8 text-muted">찾는 페이지가 없어요.</p>
      <Link href="/" className={OUTLINE_BUTTON}>
        홈으로
      </Link>
    </div>
  );
}
