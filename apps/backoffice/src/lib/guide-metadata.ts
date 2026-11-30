import type { Metadata } from 'next';
import { getGuideArticle } from '@/content/guide/registry';
import { ADMIN_SERVICE_LABELS, type AdminService } from '@/lib/admin-auth-api';

/** 설명서 페이지 제목 (브라우저 탭) */
export function guideMetadata(service: AdminService, slug: string): Metadata {
  const article = getGuideArticle(service, slug);
  const serviceLabel = ADMIN_SERVICE_LABELS[service];

  return {
    title: article
      ? `${article.title} | 사용 설명서 | ${serviceLabel}`
      : `사용 설명서 | ${serviceLabel}`,
  };
}
