import type { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/** 밖에서 받은 트랜잭션. 연동 API가 멱등 기록과 업무 변경을 한 트랜잭션에 넣을 때 넘긴다 (ADR-0020 4-4). */
export type Transaction = Prisma.TransactionClient;

/** 트랜잭션 안이면 그 클라이언트로, 아니면 기본 클라이언트로 쓴다. */
export type DbClient = PrismaService | Transaction;

/**
 * tx가 있으면 그 트랜잭션 안에서 fn을 바로 부르고, 없으면 지금처럼 새 트랜잭션을 연다.
 * 화면용 API는 tx를 넘기지 않으므로 동작이 그대로다.
 */
export function runInTransaction<T>(
  prisma: PrismaService,
  tx: Transaction | undefined,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return tx ? fn(tx) : prisma.$transaction(fn);
}
