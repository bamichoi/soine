// 도는 원 (docs/design/agent-chat.md 14절). 글자색을 따르고, 움직임 줄이기 설정이면 멈춘다. 아이콘 파일이 아니라 테두리로 그린다.
export function AgentSpinner({ className = 'size-3.5' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-current/25 border-t-current motion-reduce:animate-none ${className}`}
    />
  );
}
