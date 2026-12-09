-- 초이돌상 예약 지출(ADR-0029). 추가만 한다(기존 표·행은 바꾸지 않는다).
-- 지출은 이력 없이 고치고 지운다(물리 삭제). 예약 행이 지워지면 지출도 지운다(CASCADE). 사람이 확정해야 함(2026-12-09 사용자 확정).
-- CreateEnum
CREATE TYPE "choidolsang"."expense_category" AS ENUM ('rice_cake');

-- CreateTable
CREATE TABLE "choidolsang"."reservation_expenses" (
    "id" UUID NOT NULL,
    "reservationId" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "category" "choidolsang"."expense_category" NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reservation_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reservation_expenses_reservation_id_position_idx" ON "choidolsang"."reservation_expenses"("reservationId", "position");

-- AddForeignKey
ALTER TABLE "choidolsang"."reservation_expenses" ADD CONSTRAINT "reservation_expenses_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "choidolsang"."reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 금액은 0원 이상(0원 허용, 2026-12-09 사용자 결정), 보이는 순서는 0부터.
ALTER TABLE "choidolsang"."reservation_expenses" ADD CONSTRAINT "reservation_expenses_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "choidolsang"."reservation_expenses" ADD CONSTRAINT "reservation_expenses_position_check" CHECK ("position" >= 0);
