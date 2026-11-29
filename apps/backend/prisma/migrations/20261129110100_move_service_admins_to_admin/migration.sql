-- 관리자 계정 통합(ADR-0014 결정 9): 서비스별 관리자 계정을 같은 id로 admin.admins에 옮긴다.
-- 계정을 합치지 않는다. 각 계정은 원래 있던 서비스 권한 하나만 받는다.
-- isActive는 옮기지 않는다(새 테이블에 없음). 세션은 옮기지 않는다(쿠키가 바뀌어 모두 다시 로그인).
-- 옛 테이블(<service>.admins, <service>.admin_sessions)은 지우지 않는다('계정 메뉴' 작업에서 정리).

-- 안전장치: 두 서비스 계정 사이에 대소문자만 다른 것까지 같은 이메일이 있으면 멈춘다.
-- 같은 서비스 안에서 대소문자만 다른 이메일도 함께 막는다(로그인은 소문자로 찾으므로 둘 중 하나는 쓸 수 없다).
-- 겹치면 사람이 먼저 정리한 뒤 다시 적용한다. 오류 메시지에는 이메일을 넣지 않고 건수만 적는다.
DO $$
DECLARE
  duplicate_count integer;
BEGIN
  SELECT count(*) INTO duplicate_count
  FROM (
    SELECT lower("email") AS normalized_email
    FROM (
      SELECT "email" FROM "choidolsang"."admins"
      UNION ALL
      SELECT "email" FROM "goodplace"."admins"
    ) AS all_admins
    GROUP BY lower("email")
    HAVING count(*) > 1
  ) AS duplicates;

  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'ADR-0014: % admin email(s) overlap (case-insensitive) between service admin tables. Resolve them before migrating.', duplicate_count;
  END IF;
END $$;

-- 초이돌상 계정
INSERT INTO "admin"."admins" (
  "id", "email", "name", "passwordHash", "failedLoginAttempts", "lockedUntil", "createdAt", "updatedAt"
)
SELECT "id", "email", "name", "passwordHash", "failedLoginAttempts", "lockedUntil", "createdAt", "updatedAt"
FROM "choidolsang"."admins";

INSERT INTO "admin"."admin_service_access" ("adminId", "service", "createdAt")
SELECT "id", 'choidolsang'::"admin"."admin_service", CURRENT_TIMESTAMP
FROM "choidolsang"."admins";

-- 굿플레이스 계정
INSERT INTO "admin"."admins" (
  "id", "email", "name", "passwordHash", "failedLoginAttempts", "lockedUntil", "createdAt", "updatedAt"
)
SELECT "id", "email", "name", "passwordHash", "failedLoginAttempts", "lockedUntil", "createdAt", "updatedAt"
FROM "goodplace"."admins";

INSERT INTO "admin"."admin_service_access" ("adminId", "service", "createdAt")
SELECT "id", 'goodplace'::"admin"."admin_service", CURRENT_TIMESTAMP
FROM "goodplace"."admins";
