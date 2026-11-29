-- 굿플레이스 백오피스 헤더 알림(관리자 공용). 초이돌상 알림(ADR-0013)과 같은 모양을 goodplace 스키마에 따로 둔다.
-- 잔금일이 지난 계약 알림은 알림 목록을 불러올 때 만들고 처리되면 resolvedAt을 채운다(ADR-0016).
-- CreateEnum
CREATE TYPE "goodplace"."notification_kind" AS ENUM ('contract_overdue');

-- CreateTable
CREATE TABLE "goodplace"."notifications" (
    "id" UUID NOT NULL,
    "kind" "goodplace"."notification_kind" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "refCode" VARCHAR(16),
    "linkPath" VARCHAR(300) NOT NULL,
    "sourceKey" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_sourceKey_key" ON "goodplace"."notifications"("sourceKey");

-- CreateIndex
CREATE INDEX "notifications_resolved_at_created_at_idx" ON "goodplace"."notifications"("resolvedAt", "createdAt" DESC);

