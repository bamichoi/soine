'use client';

import { useSearchParams } from 'next/navigation';
import { FollowUpCandidates } from '@/components/follow-up-candidates';
import { FollowUpStartForm } from '@/components/follow-up-start-form';
import { parseAgentId } from '@/lib/agent-api';

// /{service}/follow-up/new: ?candidate=<actionLogId>가 UUID면 평가 시작 폼, 아니면 후보 목록
// (docs/design/follow-up-start.md 1절). 후보가 바뀌면 폼을 새로 그린다(적은 글을 다른 결정에 옮기지 않음).
export function FollowUpNewView() {
  const candidateId = parseAgentId(useSearchParams().get('candidate'));

  return candidateId ? (
    <div className="max-w-4xl">
      <FollowUpStartForm candidateId={candidateId} key={candidateId} />
    </div>
  ) : (
    <FollowUpCandidates />
  );
}
