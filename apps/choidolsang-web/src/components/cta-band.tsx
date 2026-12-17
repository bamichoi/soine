import Link from 'next/link';
import { OUTLINE_BUTTON } from './button-styles';

/** 문의 띠 (명세 2-3). Home·About·Archive·Concepts 목록 아래에만 둔다. */
export function CtaBand() {
  return (
    <section aria-label="문의" className="border-line border-t px-(--gutter) py-18 text-center">
      <p className="mb-6 font-serif text-[28px] leading-[1.3]">돌상 상담은 카카오톡으로.</p>
      <Link href="/contact" className={OUTLINE_BUTTON}>
        문의하기
      </Link>
    </section>
  );
}
