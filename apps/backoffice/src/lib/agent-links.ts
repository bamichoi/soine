// 승인 카드 대상 → 백오피스 상세 주소 (docs/design/agent-chat.md 4·7절).
// 단델리온 target은 {object(표시 이름), key, label}만 준다. object 이름과 key 모양이 soine 번호(코드)일 때만
// 상세 주소를 만든다. 맞지 않으면 링크 없이 글자만 보인다.
import type { AdminService } from './admin-auth-api';
import type { AgentActionTarget } from './agent-types';

const TARGET_PATHS: Record<AdminService, Map<string, string>> = {
  choidolsang: new Map([
    ['문의', 'inquiries'],
    ['예약', 'reservations'],
  ]),
  goodplace: new Map([
    ['고객', 'customers'],
    ['매물', 'listings'],
    ['미팅', 'meetings'],
  ]),
};

/** soine 번호 모양(영문 대문자·숫자) */
const CODE_PATTERN = /^[A-Z0-9]{6,12}$/;

export function agentTargetHref(
  service: AdminService,
  target: AgentActionTarget | null,
): string | null {
  if (!target) {
    return null;
  }

  const path = TARGET_PATHS[service].get(target.object.trim());
  const key = target.key.trim();
  return path && CODE_PATTERN.test(key) ? `/${service}/${path}/${encodeURIComponent(key)}` : null;
}
