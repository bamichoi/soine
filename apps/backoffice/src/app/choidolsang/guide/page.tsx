import { redirect } from 'next/navigation';
import { GUIDE_FIRST_SLUG, guideHref } from '@/content/guide/registry';

// 사용 설명서 첫 주소는 첫 글(시작하기)로 보낸다.
export default function ChoidolsangGuideIndexPage() {
  redirect(guideHref('choidolsang', GUIDE_FIRST_SLUG));
}
