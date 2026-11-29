-- 예약 담당자(고정 목록). 기존 예약은 비어 있고(미정) 수정할 때 고른다(ADR-0012).
-- CreateEnum
CREATE TYPE "choidolsang"."reservation_assignee" AS ENUM ('choi_gilwoo', 'jo_yura');

-- AlterTable
ALTER TABLE "choidolsang"."reservations" ADD COLUMN "assignees" "choidolsang"."reservation_assignee"[] DEFAULT ARRAY[]::"choidolsang"."reservation_assignee"[];
