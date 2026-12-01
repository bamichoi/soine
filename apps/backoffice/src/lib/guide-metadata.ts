import type { Metadata } from 'next';
import { getGuideArticle } from '@/content/guide/registry';
import type { AdminService } from '@/lib/admin-auth-api';

/** 설명서 페이지 제목 (브라우저 탭). 뒤의 '| <서비스> 관리자'는 서비스 레이아웃이 붙인다. */
export function guideMetadata(service: AdminService, slug: string): Metadata {
  const article = getGuideArticle(service, slug);

  return {
    title: article ? `${article.title} | 사용 설명서` : '사용 설명서',
  };
}
