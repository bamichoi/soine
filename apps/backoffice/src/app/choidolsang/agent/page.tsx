import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AgentChat } from '@/components/agent-chat';

export const metadata: Metadata = {
  title: '에이전트 | 초이돌상',
};

// 에이전트 대화 (docs/design/agent-chat.md). 페이지는 스크롤되지 않고 화면 높이를 채운다(헤더 제외).
export default function ChoidolsangAgentPage() {
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col px-4 pt-1 pb-4 md:h-[calc(100dvh-4rem)] md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">에이전트</h1>
      {/* 대화 id(?c=)를 URL에서 읽으므로 Suspense가 필요하다. */}
      <Suspense>
        <AgentChat />
      </Suspense>
    </div>
  );
}
