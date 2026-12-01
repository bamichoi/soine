-- 단델리온 연동 감사 로그에 실행자(actor)와 실행 정보(context)를 더한다 (ADR-0021 결정 7-5).
-- 모두 NULL 허용이다. 기존 행은 NULL로 남는다. admin 스키마와 외래키를 맺지 않는다.
-- AlterTable
ALTER TABLE "integration"."dandelion_audit_logs" ADD COLUMN     "actionRequestId" UUID,
ADD COLUMN     "actorId" UUID,
ADD COLUMN     "actorName" VARCHAR(100),
ADD COLUMN     "runId" UUID;

-- CreateIndex
CREATE INDEX "dandelion_audit_logs_actor_id_idx" ON "integration"."dandelion_audit_logs"("actorId", "createdAt" DESC);
