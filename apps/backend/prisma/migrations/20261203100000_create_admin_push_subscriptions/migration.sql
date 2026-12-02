-- 백오피스 웹 푸시 (ADR-0027 2-1, 2-1-1).
-- 관리자별 푸시 받을 서비스(B안): 권한 행에 켜기·끄기와 마지막으로 바꾼 사람·시각을 둔다. 기존 권한은 모두 켬으로 시작한다.
-- AlterTable
ALTER TABLE "admin"."admin_service_access" ADD COLUMN     "pushEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "pushUpdatedAt" TIMESTAMPTZ(3),
ADD COLUMN     "pushUpdatedById" UUID;

-- 기기 하나의 웹 푸시 구독. admin 스키마 안에서만 외래키를 맺는다(서비스 스키마와 외래키 없음).
-- CreateTable
CREATE TABLE "admin"."push_subscriptions" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "endpoint" VARCHAR(2048) NOT NULL,
    "p256dh" VARCHAR(100) NOT NULL,
    "auth" VARCHAR(50) NOT NULL,
    "userAgent" VARCHAR(300),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "lastSuccessAt" TIMESTAMPTZ(3),
    "lastFailureAt" TIMESTAMPTZ(3),
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "lastTestAt" TIMESTAMPTZ(3),

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "admin"."push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_adminId_idx" ON "admin"."push_subscriptions"("adminId");

-- AddForeignKey
ALTER TABLE "admin"."admin_service_access" ADD CONSTRAINT "admin_service_access_pushUpdatedById_fkey" FOREIGN KEY ("pushUpdatedById") REFERENCES "admin"."admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin"."push_subscriptions" ADD CONSTRAINT "push_subscriptions_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin"."admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;
