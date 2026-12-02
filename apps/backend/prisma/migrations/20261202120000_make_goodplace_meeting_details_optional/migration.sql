-- 미팅의 자세한 항목을 선택으로 바꾼다(ADR-0026 9절). 필수는 고객·미팅 이름·첫 미팅 일시만 남는다.
-- NOT NULL만 풀고 값은 그대로라 데이터 변경이 없다. 되돌리려면 NULL 행을 먼저 채워야 한다.
-- AlterTable
ALTER TABLE "goodplace"."meetings" ALTER COLUMN "interestArea" DROP NOT NULL,
ALTER COLUMN "desiredBusiness" DROP NOT NULL,
ALTER COLUMN "desiredPyeongMin" DROP NOT NULL,
ALTER COLUMN "desiredPyeongMax" DROP NOT NULL,
ALTER COLUMN "desiredFloor" DROP NOT NULL,
ALTER COLUMN "desiredRent" DROP NOT NULL,
ALTER COLUMN "maxDeposit" DROP NOT NULL,
ALTER COLUMN "maxPremium" DROP NOT NULL,
ALTER COLUMN "inflowSource" DROP NOT NULL;
