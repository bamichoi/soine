import type { Metadata } from 'next';
import { AccountListPage } from '@/components/admin-account-pages';

export const metadata: Metadata = {
  title: '계정',
};

export default function ChoidolsangAccountsPage() {
  return <AccountListPage />;
}
