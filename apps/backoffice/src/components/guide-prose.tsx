import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  type GuideArticle,
  type GuideArticleSection,
  getGuideArticle,
  getGuideMenuOverview,
} from '@/content/guide/registry';
import type { GuideCallout, GuideTerm } from '@/content/guide/types';
import type { AdminService } from '@/lib/admin-auth-api';
import { FOCUS_CLASS_NAME } from '@/lib/ui';

// 설명서 본문 (docs/design/backoffice-guide.md 4절). 점 목록·단계 번호 모양은 globals.css의 guide-* 클래스. 도움말 패널(작은 크기)과 설명서 페이지(큰 크기)가 같은 글을 그린다.
// 글은 TS 객체라 HTML이 들어갈 수 없다. 문자열 안의 `백틱`만 화면 글자 태그로 바꾼다.
// 제목 단계: 페이지·패널 제목이 h2라 글의 소제목(##)은 h3, 그 아래(###)는 h4로 둔다. 모양은 명세의 ##·###와 같다.

export type GuideProseSize = 'panel' | 'page';

type BlockKind = 'lead' | 'h2' | 'h3' | 'body';

type Block = { kind: BlockKind; key: string; node: ReactNode };

const SIZE = {
  page: {
    callout: 'px-[18px] py-3.5 leading-6',
    h2: 'text-[19px]',
    h2Gap: 'mt-10',
    h3: 'text-[15px]',
    h3Gap: 'mt-6',
    table: 'text-sm leading-[22px]',
    wrapper: 'guide-prose-page text-[15px] leading-7',
  },
  panel: {
    callout: 'px-4 py-3 leading-[22px]',
    h2: 'text-base',
    h2Gap: 'mt-7',
    h3: 'text-sm',
    h3Gap: 'mt-5',
    table: 'text-[13px] leading-5',
    wrapper: 'text-sm leading-6',
  },
} as const;

const TAG_CLASS_NAME =
  'mr-px inline-flex h-[22px] items-center rounded-md px-[5px] align-[1px] text-[13px] leading-none font-semibold whitespace-nowrap text-[var(--foreground)]';

const LINK_CLASS_NAME = `cursor-pointer rounded-sm font-semibold text-[var(--brand)] underline-offset-4 hover:underline ${FOCUS_CLASS_NAME}`;

/** `백틱` 안 글자를 화면 글자 태그로. 태그 바탕은 놓인 곳(본문/상자·표 안)에 따라 다르다. */
export function GuideText({
  text,
  place = 'body',
}: {
  text: string;
  place?: 'body' | 'box';
}): ReactNode {
  const parts = text.split('`');
  const tagBackground = place === 'box' ? 'bg-[var(--surface)]' : 'bg-[var(--background)]';

  return parts.map((part, index) =>
    index % 2 === 1 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: 고정 문자열을 나눈 조각이라 순서가 바뀌지 않는다.
      <span className={`${TAG_CLASS_NAME} ${tagBackground}`} key={index}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function TermList({ terms }: { terms: GuideTerm[] }) {
  return (
    <ul>
      {terms.map((item) => (
        <li className="guide-bullet" key={item.term}>
          <span className="font-bold">
            <GuideText text={item.term} />
          </span>
          {': '}
          <GuideText text={item.meaning} />
        </li>
      ))}
    </ul>
  );
}

function StateTable({ states, size }: { states: GuideTerm[]; size: GuideProseSize }) {
  return (
    <div className="overflow-x-auto rounded-[14px] bg-[var(--background)] px-3.5 py-1">
      <table className={`w-full border-collapse text-left ${SIZE[size].table}`}>
        <thead>
          <tr>
            <th
              className="h-9 border-b border-[var(--line)] pr-4 text-xs font-semibold text-[var(--muted)]"
              scope="col"
            >
              상태
            </th>
            <th
              className="h-9 border-b border-[var(--line)] pr-2 text-xs font-semibold text-[var(--muted)]"
              scope="col"
            >
              뜻
            </th>
          </tr>
        </thead>
        <tbody>
          {states.map((item) => (
            <tr className="border-b border-[var(--line)]/60 last:border-b-0" key={item.term}>
              <th
                className="w-[1%] py-2 pr-4 align-top font-semibold whitespace-nowrap"
                scope="row"
              >
                {item.term}
              </th>
              <td className="py-2 pr-2 align-top">
                <GuideText place="box" text={item.meaning} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Callout({ callout, size }: { callout: GuideCallout; size: GuideProseSize }) {
  const isWarning = callout.tone === 'warning';

  return (
    <div
      className={`rounded-[14px] text-sm ${SIZE[size].callout} ${
        isWarning ? 'bg-[var(--warning-soft)]' : 'bg-[var(--brand-soft)]'
      }`}
      role="note"
    >
      <strong
        className={`mb-0.5 block text-[13px] font-extrabold ${
          isWarning ? 'text-[var(--warning)]' : 'text-[var(--brand-strong)]'
        }`}
      >
        {isWarning ? '주의' : '참고'}
      </strong>
      <GuideText place="box" text={callout.text} />
    </div>
  );
}

function MenuOverview({ service, onNavigate }: { service: AdminService; onNavigate?: () => void }) {
  const overview = getGuideMenuOverview(service);

  return (
    <>
      <ul>
        {overview.items.map((item) => (
          <li className="guide-bullet" key={item.href}>
            <Link className={LINK_CLASS_NAME} href={item.href} onClick={onNavigate}>
              {item.label}
            </Link>
            {': '}
            <GuideText text={item.intro} />
          </li>
        ))}
      </ul>
      {overview.pending.length > 0 ? (
        <p>{overview.pending.join('·')} 메뉴의 설명은 준비하고 있어요.</p>
      ) : null}
      {overview.preparing.length > 0 ? (
        <p>{overview.preparing.join('·')}는 준비 중인 메뉴예요.</p>
      ) : null}
    </>
  );
}

type SectionArgs = {
  section: GuideArticleSection;
  service: AdminService;
  idPrefix: string;
  size: GuideProseSize;
  onNavigate?: () => void;
};

/** 소제목 → 하는 일 → (메뉴 한눈에 보기) → 주요 항목 뜻 */
function introBlocks({ section, service, idPrefix, size, onNavigate }: SectionArgs): Block[] {
  const key = section.anchor;
  const blocks: Block[] = [];
  const h3ClassName = `${SIZE[size].h3} font-bold`;

  blocks.push({
    key: `${key}-title`,
    kind: 'h2',
    node: (
      <h3
        className={`scroll-mt-20 ${SIZE[size].h2} leading-[1.4] font-extrabold`}
        id={`${idPrefix}${section.anchor}`}
      >
        {section.title}
      </h3>
    ),
  });

  for (const [index, text] of (section.does ?? []).entries()) {
    blocks.push({
      key: `${key}-does-${index}`,
      kind: 'body',
      node: (
        <p>
          <GuideText text={text} />
        </p>
      ),
    });
  }

  if (section.menuOverview) {
    blocks.push({
      key: `${key}-menus`,
      kind: 'body',
      node: <MenuOverview onNavigate={onNavigate} service={service} />,
    });
  }

  const hasTerms = (section.terms?.length ?? 0) > 0 || (section.states?.length ?? 0) > 0;

  if (hasTerms && section.screen) {
    blocks.push({
      key: `${key}-terms-title`,
      kind: 'h3',
      node: <h4 className={h3ClassName}>주요 항목 뜻</h4>,
    });
  }

  if (section.terms?.length) {
    blocks.push({
      key: `${key}-terms`,
      kind: 'body',
      node: <TermList terms={section.terms} />,
    });
  }

  if (section.states?.length) {
    blocks.push({
      key: `${key}-states`,
      kind: 'body',
      node: <StateTable size={size} states={section.states} />,
    });
  }

  return blocks;
}

/** 자주 하는 작업 → 자주 묻는 질문 */
function practiceBlocks({ section, size }: SectionArgs): Block[] {
  const key = section.anchor;
  const blocks: Block[] = [];
  const h3ClassName = `${SIZE[size].h3} font-bold`;

  for (const task of section.tasks ?? []) {
    blocks.push({
      key: `${key}-task-${task.title}`,
      kind: 'h3',
      node: <h4 className={h3ClassName}>{task.title}</h4>,
    });
    blocks.push({
      key: `${key}-task-${task.title}-steps`,
      kind: 'body',
      node: (
        <ol className="guide-steps">
          {task.steps.map((step) => (
            <li className="guide-step" key={step}>
              <GuideText text={step} />
            </li>
          ))}
        </ol>
      ),
    });
  }

  for (const item of section.questions ?? []) {
    blocks.push({
      key: `${key}-q-${item.question}`,
      kind: 'h3',
      node: (
        <h4 className={h3ClassName}>
          <GuideText text={item.question} />
        </h4>
      ),
    });

    for (const [index, text] of item.answer.entries()) {
      blocks.push({
        key: `${key}-q-${item.question}-${index}`,
        kind: 'body',
        node: (
          <p>
            <GuideText text={text} />
          </p>
        ),
      });
    }
  }

  return blocks;
}

/** 주의할 점 → 참고·주의 상자 → 함께 보기 */
function closingBlocks({ section, service, size, onNavigate }: SectionArgs): Block[] {
  const key = section.anchor;
  const blocks: Block[] = [];
  const h3ClassName = `${SIZE[size].h3} font-bold`;

  if (section.cautions?.length) {
    blocks.push({
      key: `${key}-cautions-title`,
      kind: 'h3',
      node: <h4 className={h3ClassName}>주의할 점</h4>,
    });
    blocks.push({
      key: `${key}-cautions`,
      kind: 'body',
      node: (
        <ul>
          {section.cautions.map((text) => (
            <li className="guide-bullet" key={text}>
              <GuideText text={text} />
            </li>
          ))}
        </ul>
      ),
    });
  }

  for (const [index, callout] of (section.callouts ?? []).entries()) {
    blocks.push({
      key: `${key}-callout-${index}`,
      kind: 'body',
      node: <Callout callout={callout} size={size} />,
    });
  }

  const related = (section.related ?? [])
    .map((slug) => getGuideArticle(service, slug))
    .filter((article): article is GuideArticle => article !== null);

  if (related.length > 0) {
    blocks.push({
      key: `${key}-related`,
      kind: 'body',
      node: (
        <p>
          <span className="text-[var(--muted)]">함께 보기: </span>
          {related.map((article, index) => (
            <span key={article.slug}>
              {index > 0 ? ', ' : null}
              <Link
                className={LINK_CLASS_NAME}
                href={`/${service}/guide/${article.slug}`}
                onClick={onNavigate}
              >
                {article.title}
              </Link>
            </span>
          ))}
        </p>
      ),
    });
  }

  return blocks;
}

function sectionBlocks(args: SectionArgs): Block[] {
  return [...introBlocks(args), ...practiceBlocks(args), ...closingBlocks(args)];
}

function blockGap(block: Block, previous: Block | undefined, size: GuideProseSize): string {
  if (!previous) {
    return '';
  }

  if (block.kind === 'h2') {
    return SIZE[size].h2Gap;
  }

  if (block.kind === 'h3') {
    return previous.kind === 'h2' ? 'mt-2' : SIZE[size].h3Gap;
  }

  return previous.kind === 'h2' || previous.kind === 'h3' ? 'mt-2' : 'mt-3';
}

type GuideProseProps = {
  article: GuideArticle;
  service: AdminService;
  size: GuideProseSize;
  /** 소제목 id 앞말. 패널과 페이지의 id가 겹치지 않게 한다. */
  idPrefix?: string;
  /** 본문 안 링크를 눌렀을 때 (모바일 시트 닫기) */
  onNavigate?: () => void;
};

/** 설명서 글 본문: 한 줄 소개 → 절(소제목 → 하는 일 → 주요 항목 뜻 → 작업 → 주의할 점 → 상자 → 함께 보기) */
export function GuideProse({ article, service, size, idPrefix = '', onNavigate }: GuideProseProps) {
  const blocks: Block[] = [
    {
      key: 'lead',
      kind: 'lead',
      node: (
        <p className="text-[var(--muted)]">
          <GuideText text={article.intro} />
        </p>
      ),
    },
    ...article.sections.flatMap((section) =>
      sectionBlocks({ idPrefix, onNavigate, section, service, size }),
    ),
  ];

  return (
    <div className={`text-[var(--foreground)] ${SIZE[size].wrapper}`}>
      {blocks.map((block, index) => (
        <div className={blockGap(block, blocks[index - 1], size)} key={block.key}>
          {block.node}
        </div>
      ))}
    </div>
  );
}
