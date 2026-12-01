-- 굿플레이스 알림 종류에 미팅 7일 진척 없음 알림을 더한다 (ADR-0016 결정 7, Issue #66).
-- enum 값만 더하고, 이 값을 쓰는 데이터는 알림 목록을 불러올 때 백엔드가 만든다.
-- AlterEnum
ALTER TYPE "goodplace"."notification_kind" ADD VALUE 'meeting_idle';
