import type { Prisma } from '../../generated/prisma/client';
import { toSeoulDate } from '../common/goodplace-fields';

// 계약 처리가 필요한 계약: 계약예정(contracting)인데 잔금일이 한국 날짜로 오늘보다 앞이다 (ADR-0016).
// 잔금일 당일은 잔금을 받는 날이라 아직 아니고, 다음 날 0시(한국 시각)부터 처리가 필요하다.
// 잔금일은 DATE 컬럼(UTC 자정)이라 오늘 한국 날짜(UTC 자정)와 그대로 견준다.

const DAY_MS = 24 * 60 * 60 * 1000;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

export function isOverdueContract(
  contract: { status: string; balanceDueOn: Date },
  now: Date,
): boolean {
  return (
    contract.status === 'contracting' &&
    contract.balanceDueOn.getTime() < toSeoulDate(now).getTime()
  );
}

export function buildOverdueContractWhere(now: Date): Prisma.GoodplaceContractWhereInput {
  return { balanceDueOn: { lt: toSeoulDate(now) }, status: 'contracting' };
}

/** 계약 처리가 필요해진 시각: 잔금일 다음 날 0시 (한국 시각) */
export function getContractOverdueSince(balanceDueOn: Date): Date {
  return new Date(balanceDueOn.getTime() + DAY_MS - SEOUL_OFFSET_MS);
}
