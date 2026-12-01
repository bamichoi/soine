// SSE 연결 수 한도 (ADR-0021 4-4, 9-1). 백엔드 프로세스 하나의 메모리 카운터로 센다(백엔드가 하나라 충분).
// - 직원 한 명·서비스 하나당 3개. 넘으면 가장 오래된 연결을 닫는다(stream_replaced).
// - 백엔드 전체 25개(단델리온 키당 30 안). 넘으면 새 연결에 503 agent_busy + Retry-After 5.
import type { AdminService } from '../../admin-session/admin-service';
import {
  SSE_BUSY_RETRY_AFTER_SECONDS,
  SSE_MAX_PER_ACTOR,
  SSE_MAX_TOTAL,
} from './dandelion-agent-constants';
import { AgentError } from './dandelion-agent-errors';

export const DANDELION_AGENT_STREAM_LIMITER = Symbol('DANDELION_AGENT_STREAM_LIMITER');

type Slot = { kick: () => void; released: boolean };

export type StreamSlot = { release: () => void };

export class AgentStreamLimiter {
  private readonly byActor = new Map<string, Slot[]>();
  private total = 0;

  constructor(
    private readonly maxPerActor = SSE_MAX_PER_ACTOR,
    private readonly maxTotal = SSE_MAX_TOTAL,
  ) {}

  get open(): number {
    return this.total;
  }

  /**
   * 연결 자리 하나를 잡는다. kick은 이 연결이 밀려날 때 불린다(자리는 이미 비운 뒤).
   * 전체 한도를 넘으면 AgentError(agent_busy)를 던진다.
   */
  acquire(service: AdminService, adminId: string, kick: () => void): StreamSlot {
    const key = `${service}:${adminId}`;
    const slots = this.byActor.get(key) ?? [];
    const kicked: Slot[] = [];

    // 같은 직원의 오래된 연결부터 비운다(새 탭이 이긴다).
    while (slots.length >= this.maxPerActor) {
      const oldest = slots.shift()!;
      this.free(oldest);
      kicked.push(oldest);
    }

    if (this.total >= this.maxTotal) {
      this.store(key, slots);

      for (const slot of kicked) {
        slot.kick();
      }

      throw new AgentError('agent_busy', SSE_BUSY_RETRY_AFTER_SECONDS);
    }

    const slot: Slot = { kick, released: false };
    slots.push(slot);
    this.store(key, slots);
    this.total += 1;

    for (const old of kicked) {
      old.kick();
    }

    return {
      release: () => {
        if (!slot.released) {
          this.free(slot);
          const current = this.byActor.get(key) ?? [];
          this.store(
            key,
            current.filter((item) => item !== slot),
          );
        }
      },
    };
  }

  private free(slot: Slot) {
    if (!slot.released) {
      slot.released = true;
      this.total -= 1;
    }
  }

  private store(key: string, slots: Slot[]) {
    if (slots.length === 0) {
      this.byActor.delete(key);
    } else {
      this.byActor.set(key, slots);
    }
  }
}
