import Link from 'next/link';
import Markdown, { type Components } from 'react-markdown';
import {
  AGENT_MARKDOWN_OPTIONS,
  createSecureMarkdownComponents,
  stripSourceMarkers,
} from '@/lib/agent-markdown-rules';
import { FOCUS_CLASS_NAME } from '@/lib/ui';

// 단델리온 답 마크다운 (docs/design/agent-chat.md 3절 answer, backoffice-guide.md 4절 모양, ADR-0021 6-3 보안).
// 설명서(GuideProse)는 TS 객체를 그리는 렌더러라 마크다운을 읽지 못한다. 그래서 같은 모양 규칙을
// react-markdown 위에 다시 적고, 점 목록·번호 원은 globals.css의 .agent-prose 규칙(설명서와 같은 값)을 쓴다.
// 보안(HTML 끔, 이미지 안 그림, 링크 http·https·앱 안 주소만)은 lib/agent-markdown-rules.ts에 있다.

const LINK_CLASS_NAME = `cursor-pointer rounded-sm font-semibold text-[var(--brand)] underline-offset-4 hover:underline ${FOCUS_CLASS_NAME}`;

const TAG_CLASS_NAME =
  'mr-px inline-flex h-[22px] items-center rounded-md bg-[var(--background)] px-[5px] align-[1px] text-[13px] leading-none font-semibold whitespace-nowrap';

const COMPONENTS: Components = {
  ...createSecureMarkdownComponents(Link, LINK_CLASS_NAME),
  blockquote: ({ children }) => (
    <blockquote className="rounded-[14px] bg-[var(--brand-soft)] px-4 py-3 text-sm leading-[22px]">
      {children}
    </blockquote>
  ),
  code: ({ children }) => <code className={TAG_CLASS_NAME}>{children}</code>,
  h1: ({ children }) => <h4 className="text-[17px] font-extrabold">{children}</h4>,
  h2: ({ children }) => <h4 className="text-[17px] font-extrabold">{children}</h4>,
  h3: ({ children }) => <h5 className="text-[15px] font-bold">{children}</h5>,
  h4: ({ children }) => <h5 className="text-[15px] font-bold">{children}</h5>,
  h5: ({ children }) => <h6 className="text-[15px] font-bold">{children}</h6>,
  h6: ({ children }) => <h6 className="text-[15px] font-bold">{children}</h6>,
  hr: () => <hr className="border-[var(--line)]/60" />,
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-[14px] bg-[var(--background)] px-3.5 py-3 text-sm leading-[22px] whitespace-pre-wrap [&_code]:inline [&_code]:h-auto [&_code]:bg-transparent [&_code]:p-0 [&_code]:align-baseline [&_code]:text-sm [&_code]:font-normal [&_code]:whitespace-pre-wrap">
      {children}
    </pre>
  ),
  strong: ({ children }) => <strong className="font-bold">{children}</strong>,
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-[14px] bg-[var(--background)] px-3.5 py-1">
      <table className="w-full border-collapse text-left text-sm leading-[22px]">{children}</table>
    </div>
  ),
  td: ({ children }) => (
    <td className="border-b border-[var(--line)]/60 py-2 pr-4 align-top first:font-semibold first:whitespace-nowrap">
      {children}
    </td>
  ),
  th: ({ children }) => (
    <th
      className="h-9 border-b border-[var(--line)] pr-4 text-xs font-semibold whitespace-nowrap text-[var(--muted)]"
      scope="col"
    >
      {children}
    </th>
  ),
  tr: ({ children }) => <tr className="last:[&>td]:border-b-0">{children}</tr>,
};

/** 대화 답·후속 평가 요약 마크다운. 크기는 대화용(15px/26px), 블록 사이 mt-2.5. */
export function AgentMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="agent-prose text-[15px] leading-[26px] break-words [&>*+*]:mt-2.5">
      <Markdown {...AGENT_MARKDOWN_OPTIONS} components={COMPONENTS}>
        {stripSourceMarkers(markdown)}
      </Markdown>
    </div>
  );
}
