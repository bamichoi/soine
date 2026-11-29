import type { Metadata } from 'next';
import { AccountNewPage } from '@/components/admin-account-pages';

export const metadata: Metadata = {
  title: '새 계정 | 굿플레이스',
};

export default function GoodplaceNewAccountPage() {
  return <AccountNewPage service="goodplace" />;
}
