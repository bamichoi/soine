-- 백오피스 헤더 알림(관리자 공용). 지난 예약 알림은 알림 목록을 불러올 때 만들고 처리되면 resolvedAt을 채운다(ADR-0013).
-- CreateEnum
CREATE TYPE "choidolsang"."notification_kind" AS ENUM ('reservation_overdue');

-- CreateTable
CREATE TABLE "choidolsang"."notifications" (
    "id" UUID NOT NULL,
    "kind" "choidolsang"."notification_kind" NOT NULL,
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
CREATE UNIQUE INDEX "notifications_sourceKey_key" ON "choidolsang"."notifications"("sourceKey");

-- CreateIndex
CREATE INDEX "notifications_resolved_at_created_at_idx" ON "choidolsang"."notifications"("resolvedAt", "createdAt" DESC);

