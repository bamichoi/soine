-- 굿플레이스 미팅 일정 표(ADR-0026 결정 1·4). 같은 고객을 만날 때마다 한 줄을 남긴다.
-- meetings.meetAt은 그대로 두고 "첫 미팅 일시"(일정 중 가장 이른 시각)로 서비스가 맞춘다.
-- CreateTable
CREATE TABLE "goodplace"."meeting_schedules" (
    "id" UUID NOT NULL,
    "meetingId" UUID NOT NULL,
    "meetAt" TIMESTAMPTZ(3) NOT NULL,
    "memo" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "meeting_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "meeting_schedules_meet_at_idx" ON "goodplace"."meeting_schedules"("meetAt");

-- CreateIndex
CREATE UNIQUE INDEX "meeting_schedules_meeting_id_meet_at_key" ON "goodplace"."meeting_schedules"("meetingId", "meetAt");

-- AddForeignKey
ALTER TABLE "goodplace"."meeting_schedules" ADD CONSTRAINT "meeting_schedules_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "goodplace"."meetings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 기존 미팅마다 지금 미팅 일시(meetAt)로 첫 일정 한 줄을 넣는다(진행중단 미팅 포함).
-- Prisma @default(uuid())는 앱에서 만드는 값이라 여기서는 gen_random_uuid()를 쓴다(PostgreSQL 13 이상).
INSERT INTO "goodplace"."meeting_schedules" ("id", "meetingId", "meetAt", "memo", "createdAt", "updatedAt")
SELECT gen_random_uuid(), m."id", m."meetAt", NULL, m."createdAt", m."createdAt"
FROM "goodplace"."meetings" m;
