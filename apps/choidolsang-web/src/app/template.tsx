import type { ReactNode } from 'react';

type TemplateProps = {
  children: ReactNode;
};

/**
 * 페이지에 들어올 때마다 본문이 1초 동안 서서히 나타난다 (명세 10-2).
 * template은 경로가 바뀌면 새로 그려지므로 첫 방문과 페이지 이동 모두에 적용된다.
 */
export default function Template({ children }: TemplateProps) {
  return <div className="animate-page-in">{children}</div>;
}
