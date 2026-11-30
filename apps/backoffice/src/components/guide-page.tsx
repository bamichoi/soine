import Link from 'next/link';
import { GuideProse } from '@/components/guide-prose';
import { GuideToc, type GuideTocGroupView } from '@/components/guide-toc';
import { Icon } from '@/components/icon';
import { Notice, PageHead } from '@/components/page-parts';
import {
  GUIDE_TOC,
  type GuideArticle,
  getGuideArticle,
  getGuideNeighbors,
  guideHref,
} from '@/content/guide/registry';
import type { AdminService } from '@/lib/admin-auth-api';
import { CARD_CLASS_NAME, FOCUS_CLASS_NAME, SMALL_BUTTON_CLASS_NAME } from '@/lib/ui';

// 전체 사용 설명서 페이지 (docs/design/backoffice-guide.md 6절). /<서비스>/guide/[slug] 두 라우트가 같이 쓴다.
// 서비스마다 자기 목차의 글만 보인다. 권한 없는 서비스 주소는 서비스 레이아웃의 AdminServiceGate가 돌려보낸다.

function tocGroups(service: AdminService): GuideTocGroupView[] {
  return GUIDE_TOC[service].map((group) => ({
    items: group.slugs.flatMap((slug) => {
      const article = getGuideArticle(service, slug);
      return article ? [{ href: guideHref(service, slug), slug, title: article.title }] : [];
    }),
    title: group.title,
  }));
}

/** 2026-11-30 → 2026.11.30 (화면 날짜 모양) */
function formatCheckedOn(value: string): string {
  return value.replaceAll('-', '.');
}

const PAGER_CLASS_NAME = `${CARD_CLASS_NAME} flex cursor-pointer flex-col gap-0.5 px-5 py-3.5 transition hover:-translate-y-px hover:shadow-(--shadow-lift) ${FOCUS_CLASS_NAME}`;

function Pager({ service, article }: { service: AdminService; article: GuideArticle }) {
  const { previous, next } = getGuideNeighbors(service, article.slug);

  return (
    <nav aria-label="앞뒤 설명" className="mt-3 grid grid-cols-2 gap-2">
      {previous ? (
        <Link className={PAGER_CLASS_NAME} href={guideHref(service, previous.slug)}>
          <span className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-[var(--muted)]">
            <Icon className="size-3.5" name="chevron-left" />
            이전
          </span>
          <b className="text-[15px] font-bold">{previous.title}</b>
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link
          className={`${PAGER_CLASS_NAME} items-end text-right`}
          href={guideHref(service, next.slug)}
        >
          <span className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-[var(--muted)]">
            다음
            <Icon className="size-3.5" name="chevron-right" />
          </span>
          <b className="text-[15px] font-bold">{next.title}</b>
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

export function GuidePage({ service, slug }: { service: AdminService; slug: string }) {
  const article = getGuideArticle(service, slug);

  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">사용 설명서</h1>
      <div className="md:flex md:items-start md:gap-10">
        <GuideToc
          currentSlug={article?.slug ?? null}
          currentTitle={article?.title ?? null}
          groups={tocGroups(service)}
          headings={
            article?.sections.map((section) => ({
              anchor: section.anchor,
              title: section.title,
            })) ?? []
          }
        />

        {article ? (
          <article className="min-w-0 flex-1 md:max-w-[720px]">
            <PageHead title={article.title}>
              {article.menu ? (
                <Link className={SMALL_BUTTON_CLASS_NAME} href={article.menu.href}>
                  {article.menu.label} 화면 열기
                  <Icon className="size-3.5" name="chevron-right" />
                </Link>
              ) : null}
            </PageHead>
            <div className="rounded-[20px] bg-[var(--surface)] p-5 md:px-8 md:pt-7 md:pb-8">
              <GuideProse article={article} service={service} size="page" />
              <p className="mt-8 text-xs text-[var(--muted)]">
                화면과 맞춰 본 날 {formatCheckedOn(article.checkedOn)}
              </p>
            </div>
            <Pager article={article} service={service} />
          </article>
        ) : (
          <div className="min-w-0 flex-1 md:max-w-[720px] md:pt-4">
            <Notice text="찾는 설명이 없습니다." />
          </div>
        )}
      </div>
    </div>
  );
}
