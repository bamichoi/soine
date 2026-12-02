-- 웹 푸시 처리를 끝낸 시각 (ADR-0027 2-2).
-- 이미 있는 알림은 모두 지금 시각으로 채워, 배포 직후 쌓인 알림이 한꺼번에 푸시로 나가지 않게 한다.
-- AlterTable
ALTER TABLE "choidolsang"."notifications" ADD COLUMN     "pushedAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "goodplace"."notifications" ADD COLUMN     "pushedAt" TIMESTAMPTZ(3);

UPDATE "choidolsang"."notifications" SET "pushedAt" = now();

UPDATE "goodplace"."notifications" SET "pushedAt" = now();

-- CreateIndex
CREATE INDEX "notifications_pushed_at_resolved_at_idx" ON "choidolsang"."notifications"("pushedAt", "resolvedAt");

-- CreateIndex
CREATE INDEX "notifications_pushed_at_resolved_at_idx" ON "goodplace"."notifications"("pushedAt", "resolvedAt");
