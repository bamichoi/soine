import argon2 from 'argon2';
import type { PrismaService } from '../prisma/prisma.service';

// 관리자 비밀번호 규칙과 해시 (ADR-0003, ADR-0015). scripts/create-admin.mjs와 같은 규칙·함수를 쓴다.

/** 새 비밀번호 최소 길이. create-admin 스크립트의 ADMIN_PASSWORD 규칙과 같다. */
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_PASSWORD_MAX_LENGTH = 128;

export function hashAdminPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyAdminPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password).catch(() => false);
}

type SessionCleanupClient = Pick<PrismaService, '$executeRaw'>;

/**
 * 그 계정의 관리자 세션을 지운다(admin.admin_sessions의 sess.adminId로 찾는다).
 * exceptSessionId를 주면 그 세션(지금 요청한 세션)은 남긴다.
 * 비밀번호를 바꾸거나 계정을 지울 때 다른 곳에 남은 로그인을 끊는 데 쓴다.
 */
export function deleteAdminSessions(
  prisma: SessionCleanupClient,
  adminId: string,
  exceptSessionId?: string,
) {
  // 값은 모두 매개변수로 넘어간다(태그 템플릿). sess는 json 컬럼이라 ->> 로 글자를 꺼낸다.
  return prisma.$executeRaw`DELETE FROM "admin"."admin_sessions" WHERE "sess"->>'adminId' = ${adminId} AND "sid" <> ${exceptSessionId ?? ''}`;
}
