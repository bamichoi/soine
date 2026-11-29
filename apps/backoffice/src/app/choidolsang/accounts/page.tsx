import type { Metadata } from 'next';
import { AccountListPage } from '@/components/admin-account-pages';

export const metadata: Metadata = {
  title: '계정 | 초이돌상',
};

export default function ChoidolsangAccountsPage() {
  return <AccountListPage />;
}
