import type { Metadata } from 'next';
import { AccountNewPage } from '@/components/admin-account-pages';

export const metadata: Metadata = {
  title: '새 계정 | 초이돌상',
};

export default function ChoidolsangNewAccountPage() {
  return <AccountNewPage service="choidolsang" />;
}
