-- 카카오톡 닉네임을 선택 항목으로 바꾼다(ADR-0028). 일정에서 바로 남기는 고객은 닉네임이 없을 수 있다.
-- NOT NULL만 풀고 값은 그대로라 데이터 변경이 없다(기존 '미입력'도 그대로). 되돌리려면 NULL 행을 먼저 채워야 한다.
-- AlterTable
ALTER TABLE "choidolsang"."inquiries" ALTER COLUMN "kakaoNickname" DROP NOT NULL;
