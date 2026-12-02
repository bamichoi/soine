import { requestAdminApi } from '@/lib/admin-auth-api';
import type { GoodplaceContractStatus, GoodplaceMeetingStatus } from '@/lib/goodplace-status';

type ScheduleCase = {
  id: string;
  /** 한국 날짜 (YYYY-MM-DD) */
  date: string;
  /** 케이스(미팅) 번호 */
  caseCode: string;
  customerName: string;
};

export type GoodplaceScheduleItem =
  | (ScheduleCase & {
      /** id는 미팅 일정 id다(같은 미팅이 같은 날 두 번 있어도 겹치지 않는다). */
      kind: 'meeting';
      meetingId: string;
      /** 이 일정의 미팅 일시 */
      meetAt: string;
      /** N번째 미팅 (1부터) */
      sequence: number;
      /** 일정 메모 */
      memo: string | null;
      /** 미팅 상태 */
      status: GoodplaceMeetingStatus;
      /** 미팅 제목 */
      title: string;
    })
  | (ScheduleCase & { kind: 'contract'; status: GoodplaceContractStatus; listingName: string })
  | (ScheduleCase & {
      /** 잔금일. id는 계약 id다. */
      kind: 'balance';
      status: GoodplaceContractStatus;
      listingName: string;
      /** 잔금(만원) */
      balance: number;
    });

/** 기간(from 이상 to 미만) 안의 미팅 일정·계약·잔금. 진행중단 미팅과 취소된 계약은 빠진다. */
export async function listGoodplaceSchedule(
  from: string,
  to: string,
): Promise<GoodplaceScheduleItem[]> {
  const response = await requestAdminApi(`goodplace/schedule?${new URLSearchParams({ from, to })}`);

  return (await response.json()) as GoodplaceScheduleItem[];
}
