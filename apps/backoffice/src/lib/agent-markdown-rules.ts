// 단델리온 답(마크다운)의 보안 규칙 (ADR-0021 6-3, U-8).
// - 원문 HTML은 그리지 않고 글자로도 보이지 않게 버린다(skipHtml, rehype-raw 쓰지 않음, dangerouslySetInnerHTML 금지).
// - 이미지는 불러오지 않는다(대체 글자만). 외부 이미지 로드로 정보가 새는 것을 막는다.
// - 링크는 앱 안 주소(/로 시작)와 http·https만. 그 밖(javascript:, data:, mailto: 등)은 글자로만.
//   밖 주소는 새 탭 + rel="noopener noreferrer".
// 모양(크기·색)은 components/agent-markdown.tsx가 맡고, 이 파일은 보안에 걸린 부분만 둔다.
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).
import { type ComponentType, createElement, type ReactNode } from 'react';
import type { Components, Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';

export type HrefKind =
  | { kind: 'internal'; href: string }
  | { kind: 'external'; href: string }
  | { kind: 'text' };

/** 링크 주소를 앱 안·밖·글자로만 중 하나로 가른다. */
export function classifyHref(href: string | null | undefined): HrefKind {
  const value = (href ?? '').trim();

  if (!value) {
    return { kind: 'text' };
  }

  // 앱 안 주소. '//host'(프로토콜 상대 주소)와 '/\host'는 밖 주소라 막는다.
  if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')) {
    return { href: value, kind: 'internal' };
  }

  try {
    const url = new URL(value);

    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return { href: url.href, kind: 'external' };
    }
  } catch {
    // 상대 주소('예약', '#a')나 깨진 주소는 글자로만
  }

  return { kind: 'text' };
}

/** react-markdown urlTransform. 허용하지 않는 주소는 빈 글자로 바꾼다(링크·이미지 모두). */
export function agentUrlTransform(url: string): string {
  const result = classifyHref(url);
  return result.kind === 'text' ? '' : result.href;
}

/** 마크다운 렌더러 공통 옵션(보안). HTML 끔, GFM 표 허용. */
export const AGENT_MARKDOWN_OPTIONS = {
  remarkPlugins: [remarkGfm],
  skipHtml: true,
  urlTransform: agentUrlTransform,
} satisfies Omit<Options, 'children'>;

export type InternalLinkComponent = ComponentType<{
  href: string;
  className?: string;
  children?: ReactNode;
}>;

/**
 * 링크·이미지 그리기. 앱 안 주소는 InternalLink(next/link), 밖은 새 탭, 나머지는 글자만.
 * 이미지는 대체 글자만 보인다.
 */
export function createSecureMarkdownComponents(
  InternalLink: InternalLinkComponent,
  linkClassName: string,
): Pick<Components, 'a' | 'img'> {
  return {
    a: ({ href, children }) => {
      const target = classifyHref(href);

      if (target.kind === 'internal') {
        return createElement(
          InternalLink,
          { className: linkClassName, href: target.href },
          children,
        );
      }

      if (target.kind === 'external') {
        return createElement(
          'a',
          {
            className: linkClassName,
            href: target.href,
            rel: 'noopener noreferrer',
            target: '_blank',
          },
          children,
        );
      }

      return createElement('span', null, children);
    },
    img: ({ alt }) => (alt ? createElement('span', null, alt) : null),
  };
}

/**
 * 단델리온 답변의 출처 번호([Q1], [Q2]…)를 지운다. 출처 번호는 답변 위 조회 결과 상자를 가리키지만
 * 직원에게는 뜻이 없어 숨긴다(2026-12-01 사용자 결정). 링크([Q1](주소))는 건드리지 않는다.
 */
export function stripSourceMarkers(markdown: string): string {
  return markdown.replace(/[ \t]*\[Q\d+\](?!\()/g, '');
}
