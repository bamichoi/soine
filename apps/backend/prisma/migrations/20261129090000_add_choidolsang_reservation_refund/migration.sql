-- 예약 취소 때 돌려준 예약금(환불액)과 남은 취소 수익을 더한다(ADR-0007, ADR-0012).
ALTER TABLE "choidolsang"."reservations" ADD COLUMN "cancelRevenue" INTEGER,
ADD COLUMN "refundAmount" INTEGER;

-- 이미 취소환불된 예약은 규칙대로 채운다(사람이 확정해야 함).
-- 취소한 날(한국 날짜)이 행사일(한국 날짜) 7일 전 당일까지면 예약금 전액 환불, 그 뒤면 환불 없음.
UPDATE "choidolsang"."reservations"
SET "refundAmount" = CASE
      WHEN ("cancelledAt" AT TIME ZONE 'Asia/Seoul')::date
        <= ("eventAt" AT TIME ZONE 'Asia/Seoul')::date - 7
      THEN "depositAmount"
      ELSE 0
    END
WHERE "status" = 'cancelled' AND "cancelledAt" IS NOT NULL;

UPDATE "choidolsang"."reservations"
SET "cancelRevenue" = "depositAmount" - "refundAmount"
WHERE "refundAmount" IS NOT NULL;

-- 환불액은 0 ~ 예약금, 취소 수익은 예약금 - 환불액. 둘은 함께 비어 있거나 함께 채워진다.
ALTER TABLE "choidolsang"."reservations" ADD CONSTRAINT "reservations_refund_check" CHECK (
  ("refundAmount" IS NULL AND "cancelRevenue" IS NULL)
  OR (
    "refundAmount" BETWEEN 0 AND "depositAmount"
    AND "cancelRevenue" = "depositAmount" - "refundAmount"
  )
);
