import type { Metadata } from 'next';
import { AccountDetailPage } from '@/components/admin-account-pages';

export const metadata: Metadata = {
  title: '계정 상세',
};

export default function GoodplaceAccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <AccountDetailPage params={params} service="goodplace" />;
}
