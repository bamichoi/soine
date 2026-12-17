import type { IconName } from '@/components/icon';
import type { AdminService } from '@/lib/admin-auth-api';

export type AdminMenuItem = {
  href: string;
  label: string;
  icon: IconName;
  /** 접었다 펼 수 있는 묶음 이름. 같은 묶음 메뉴는 이어서 둔다. */
  group?: AdminMenuGroup;
  /**
   * 사이드바·설명서 '메뉴 한눈에 보기'·목차에서 숨긴다. 주소로 직접 들어가면 화면은 그대로 열린다(ADR-0028).
   * 되돌릴 때는 이 표시만 지운다.
   */
  hidden?: true;
};

/** 메뉴 묶음. 기본은 접혀 있고, 그 안의 화면에 있으면 펼친다. */
export type AdminMenuGroup = 'more';

export const ADMIN_MENU_GROUPS: Record<AdminMenuGroup, { label: string; icon: IconName }> = {
  more: { icon: 'folder', label: '기타' },
};

// 서비스별 백오피스 메뉴. 순서대로 사이드바에 표시한다.
// '계정'은 두 서비스 모두 맨 아래에 두고 같은 화면(전체 관리자 계정)을 보여 준다 (ADR-0015).
export const ADMIN_MENUS: Record<AdminService, AdminMenuItem[]> = {
  choidolsang: [
    { href: '/choidolsang/dashboard', icon: 'layout-dashboard', label: '대시보드' },
    { href: '/choidolsang/schedule', icon: 'calendar', label: '일정' },
    // ADR-0028에서 숨겼다가 2026-12-09 사용자 요청으로 다시 보인다.
    { href: '/choidolsang/inquiries', icon: 'message', label: '문의' },
    { href: '/choidolsang/reservations', icon: 'clipboard-check', label: '예약' },
    { href: '/choidolsang/agent', icon: 'bot', label: '에이전트' },
    // 고객 사이트 사진 관리 (ADR-0031). 2026-12-17 사용자 요청으로 '홈페이지'로 이름을 바꾸고 기타 묶음에 둔다.
    { group: 'more', href: '/choidolsang/portfolio', icon: 'photo', label: '홈페이지' },
    // '기타' 묶음 (2026-12-02 사용자 결정). 기본 접힘.
    { group: 'more', href: '/choidolsang/concepts', icon: 'sparkles', label: '돌상 컨셉' },
    { group: 'more', href: '/choidolsang/marketing', icon: 'megaphone', label: '마케팅' },
    { group: 'more', href: '/choidolsang/sales', icon: 'chart-bar', label: '매출' },
    { group: 'more', href: '/choidolsang/follow-up', icon: 'gavel', label: '후속 평가' },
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
