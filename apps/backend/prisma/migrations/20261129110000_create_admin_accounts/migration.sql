-- 관리자 계정 통합(ADR-0014): 공통 admin 스키마에 계정·서비스 권한·세션 테이블을 만든다.
-- admin 스키마의 테이블은 서비스 스키마(choidolsang, goodplace)를 참조하지 않는다.
-- 기존 계정 옮기기는 다음 마이그레이션에서 한다(enum을 만든 마이그레이션과 그 값을 쓰는 데이터 변경을 나눈다).

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "admin";

-- CreateEnum
CREATE TYPE "admin"."admin_service" AS ENUM ('choidolsang', 'goodplace');

-- CreateTable
CREATE TABLE "admin"."admins" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin"."admin_service_access" (
    "adminId" UUID NOT NULL,
    "service" "admin"."admin_service" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_service_access_pkey" PRIMARY KEY ("adminId","service")
);

-- CreateTable
CREATE TABLE "admin"."admin_sessions" (
    "sid" VARCHAR(255) NOT NULL,
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("sid")
);

-- CreateIndex
CREATE UNIQUE INDEX "admins_email_key" ON "admin"."admins"("email");

-- CreateIndex
CREATE INDEX "admin_sessions_expire_idx" ON "admin"."admin_sessions"("expire");

-- AddForeignKey
ALTER TABLE "admin"."admin_service_access" ADD CONSTRAINT "admin_service_access_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin"."admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

