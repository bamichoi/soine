import type { IconName } from '@/components/icon';
import type { AdminService } from '@/lib/admin-auth-api';

export type AdminMenuItem = {
  href: string;
  label: string;
  icon: IconName;
};

// 서비스별 백오피스 메뉴. 순서대로 사이드바에 표시한다.
// '계정'은 두 서비스 모두 맨 아래에 두고 같은 화면(전체 관리자 계정)을 보여 준다 (ADR-0015).
export const ADMIN_MENUS: Record<AdminService, AdminMenuItem[]> = {
  choidolsang: [
    { href: '/choidolsang/dashboard', icon: 'layout-dashboard', label: '대시보드' },
    { href: '/choidolsang/schedule', icon: 'calendar', label: '일정' },
    { href: '/choidolsang/inquiries', icon: 'message', label: '문의' },
    { href: '/choidolsang/reservations', icon: 'clipboard-check', label: '예약' },
    { href: '/choidolsang/concepts', icon: 'sparkles', label: '돌상 컨셉' },
    { href: '/choidolsang/marketing', icon: 'megaphone', label: '마케팅' },
    { href: '/choidolsang/sales', icon: 'chart-bar', label: '매출' },
    { href: '/choidolsang/agent', icon: 'bot', label: '에이전트' },
    { href: '/choidolsang/follow-up', icon: 'gavel', label: '후속 평가' },
    { href: '/choidolsang/accounts', icon: 'user-cog', label: '계정' },
  ],
  goodplace: [
    { href: '/goodplace/dashboard', icon: 'layout-dashboard', label: '대시보드' },
    { href: '/goodplace/schedule', icon: 'calendar', label: '일정' },
    { href: '/goodplace/listings', icon: 'home', label: '매물' },
    { href: '/goodplace/meetings', icon: 'handshake', label: '미팅' },
    { href: '/goodplace/contracts', icon: 'file-text', label: '계약' },
    { href: '/goodplace/customers', icon: 'users', label: '고객' },
    { href: '/goodplace/ads', icon: 'megaphone', label: '광고' },
    { href: '/goodplace/income', icon: 'wallet', label: '수입' },
    { href: '/goodplace/agent', icon: 'bot', label: '에이전트' },
    { href: '/goodplace/follow-up', icon: 'gavel', label: '후속 평가' },
    { href: '/goodplace/accounts', icon: 'user-cog', label: '계정' },
  ],
};
