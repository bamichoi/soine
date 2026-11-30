-- 대화창 승인·거절 기록 (ADR-0021 결정 6-4). integration 스키마, 다른 스키마(admin 포함)와 외래키를 맺지 않는다.
-- 본문(거절 사유 포함)은 넣지 않는다. 1년 보관(백엔드가 하루 한 번 이하 정리).
-- CreateTable
CREATE TABLE "integration"."dandelion_agent_decisions" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "service" VARCHAR(20) NOT NULL,
    "adminId" UUID NOT NULL,
    "adminName" VARCHAR(100) NOT NULL,
    "decision" VARCHAR(10) NOT NULL,
    "actionRequestId" UUID NOT NULL,
    "runId" UUID,
    "idempotencyKey" VARCHAR(100) NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "outcome" VARCHAR(20) NOT NULL,
    "errorCode" VARCHAR(40),
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dandelion_agent_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dandelion_agent_decisions_created_at_idx" ON "integration"."dandelion_agent_decisions"("createdAt");

-- CreateIndex
CREATE INDEX "dandelion_agent_decisions_admin_id_idx" ON "integration"."dandelion_agent_decisions"("adminId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "dandelion_agent_decisions_action_request_id_idx" ON "integration"."dandelion_agent_decisions"("actionRequestId");

