-- 초이돌상 문의에 카카오톡 닉네임(필수)을 더한다 (ADR-0024).
-- 기존 문의는 닉네임을 모르므로 '미입력'으로 채운 뒤 NOT NULL로 바꾼다.
-- AlterTable
ALTER TABLE "choidolsang"."inquiries" ADD COLUMN "kakaoNickname" VARCHAR(50);

UPDATE "choidolsang"."inquiries" SET "kakaoNickname" = '미입력' WHERE "kakaoNickname" IS NULL;

ALTER TABLE "choidolsang"."inquiries" ALTER COLUMN "kakaoNickname" SET NOT NULL;
