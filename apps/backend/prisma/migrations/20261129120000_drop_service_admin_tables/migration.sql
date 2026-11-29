-- 옛 서비스별 관리자 테이블 정리 (ADR-0014 결정 9, ADR-0015).
-- 계정은 20261129110100_move_service_admins_to_admin 에서 admin.admins로 옮겼고, 그 뒤로 쓰지 않는다.
-- 데이터 삭제다(되돌릴 수 없음). 사람이 확정해야 함. 운영에 적용하기 전에 아래 네 테이블을 백업한다
-- (예: pg_dump -t 'choidolsang.admins' -t 'choidolsang.admin_sessions' -t 'goodplace.admins' -t 'goodplace.admin_sessions').

-- 안전장치: 옛 계정 중 admin.admins로 옮겨지지 않은 것(같은 id가 없음)이 있으면 멈춘다.
-- 오류 메시지에는 이메일을 넣지 않고 건수만 적는다.
DO $$
DECLARE
  missing_count integer;
BEGIN
  SELECT count(*) INTO missing_count
  FROM (
    SELECT "id" FROM "choidolsang"."admins"
    UNION ALL
    SELECT "id" FROM "goodplace"."admins"
  ) AS old_admins
  WHERE NOT EXISTS (SELECT 1 FROM "admin"."admins" AS a WHERE a."id" = old_admins."id");

  IF missing_count > 0 THEN
    RAISE EXCEPTION 'ADR-0015: % old service admin(s) were not moved to admin.admins. Resolve them before dropping the old tables.', missing_count;
  END IF;
END $$;

-- DropTable
DROP TABLE "choidolsang"."admin_sessions";

-- DropTable
DROP TABLE "choidolsang"."admins";

-- DropTable
DROP TABLE "goodplace"."admin_sessions";

-- DropTable
DROP TABLE "goodplace"."admins";
