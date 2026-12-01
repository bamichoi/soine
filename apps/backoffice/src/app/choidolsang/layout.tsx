import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminServiceGate } from '@/components/admin-service-gate';

// 이 서비스의 모든 페이지 탭 제목 뒤에 '| 초이돌상 관리자'를 붙인다. 페이지는 앞부분만 적는다.
export const metadata: Metadata = {
  title: { default: '초이돌상 관리자', template: '%s | 초이돌상 관리자' },
};

export default function ChoidolsangLayout({ children }: { children: ReactNode }) {
  return <AdminServiceGate service="choidolsang">{children}</AdminServiceGate>;
}
