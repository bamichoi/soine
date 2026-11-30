-- 단델리온 연동 API의 멱등 기록·감사 로그 (ADR-0020). integration 스키마는 다른 스키마와 외래키를 맺지 않는다.
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "integration";

-- CreateTable
CREATE TABLE "integration"."dandelion_idempotency_records" (
    "keyId" VARCHAR(64) NOT NULL,
    "idempotencyKey" VARCHAR(200) NOT NULL,
    "service" VARCHAR(20) NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "path" VARCHAR(500) NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "responseBody" JSONB NOT NULL,
    "targetType" VARCHAR(40),
    "targetId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dandelion_idempotency_records_pkey" PRIMARY KEY ("keyId","idempotencyKey")
);

-- CreateTable
CREATE TABLE "integration"."dandelion_audit_logs" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "keyId" VARCHAR(64) NOT NULL,
    "service" VARCHAR(20) NOT NULL,
    "secretSlot" INTEGER NOT NULL,
    "clientIp" VARCHAR(45),
    "action" VARCHAR(60) NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "path" VARCHAR(500) NOT NULL,
    "idempotencyKey" VARCHAR(200),
    "requestHash" CHAR(64),
    "targetType" VARCHAR(40),
    "targetId" UUID,
    "statusCode" INTEGER NOT NULL,
    "errorCode" VARCHAR(40),
    "outcome" VARCHAR(20) NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dandelion_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dandelion_idempotency_expires_at_idx" ON "integration"."dandelion_idempotency_records"("expiresAt");

-- CreateIndex
CREATE INDEX "dandelion_audit_logs_created_at_idx" ON "integration"."dandelion_audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "dandelion_audit_logs_key_id_idx" ON "integration"."dandelion_audit_logs"("keyId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "dandelion_audit_logs_target_id_idx" ON "integration"."dandelion_audit_logs"("targetId");
