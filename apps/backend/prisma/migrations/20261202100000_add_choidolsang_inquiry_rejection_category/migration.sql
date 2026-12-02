-- 초이돌상 문의에 거절 사유 종류를 더한다 (ADR-0025).
-- 거절(rejected) 상태일 때만 값이 있다. 이미 거절된 문의는 모두 '일정 중복'(schedule_conflict)으로 채운다(사용자 결정).
-- 새 enum 타입을 만들고 같은 마이그레이션에서 쓰는 것은 기존 enum에 값을 더하는 것과 달리 한 트랜잭션에서 된다.
-- CreateEnum
CREATE TYPE "choidolsang"."rejection_category" AS ENUM ('schedule_conflict', 'price', 'location', 'no_response', 'other');

-- AlterTable
ALTER TABLE "choidolsang"."inquiries" ADD COLUMN     "rejectionCategory" "choidolsang"."rejection_category";

UPDATE "choidolsang"."inquiries"
SET "rejectionCategory" = 'schedule_conflict'
WHERE "status" = 'rejected' AND "rejectionCategory" IS NULL;
