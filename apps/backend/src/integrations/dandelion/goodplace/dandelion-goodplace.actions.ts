// 단델리온 연동 굿플레이스 업무 동작 (ADR-0022 결정 4, G1~G16, ADR-0026 G17·G18).
// 사람이 확정해야 함: 데이터 변경·삭제(G10)·돈(G13~G16).
//
// 모든 동작은 DandelionIdempotencyService가 연 트랜잭션(tx) 안에서 돈다(초이돌상과 같은 방식).
//  1. 대상 행을 SELECT ... FOR UPDATE로 잠그고 읽는다(굿플레이스 잠금 순서: 미팅 → 계약 → 매물).
//     고객·매물만 바꾸는 작업은 그 행만 잠근다.
//  2. expectedStatus·expectedUpdatedAt·expectedMeetingStatus를 비교한다. 다르면 409 STATE_CHANGED,
//     같지만 그 상태에서 할 수 없는 전환이면 422 INVALID_TRANSITION.
//  3. 기존 굿플레이스 서비스 메서드를 같은 tx로 부른다. DB를 직접 고치지 않는다.
//  4. 응답 data를 같은 트랜잭션 안에서 만든다(커밋 전 상태).
// 서비스가 던진 예외는 DandelionIdempotencyService가 오류 코드로 바꾼다(dandelion-errors.ts).
// 연동은 UUID를 받고, 서비스는 번호(code)를 받으므로 여기서 바꿔 넘긴다(ADR-0020 1-2).
import { Injectable } from '@nestjs/common';
import type { Transaction } from '../../../common/transaction';
import { CONTRACTABLE_MEETING_STATUSES, lockRow } from '../../../goodplace/common/status-sync';
import type { LogRecordDto } from '../../../goodplace/common/log-record.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { GoodplaceContractsService } from '../../../goodplace/contracts/contracts.service';
import type { ContractFieldsDto } from '../../../goodplace/contracts/dto/contract.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { GoodplaceCustomersService } from '../../../goodplace/customers/customers.service';
import type { CustomerDto } from '../../../goodplace/customers/dto/customer.dto';
import type { ListingDto } from '../../../goodplace/listings/dto/listing.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { GoodplaceListingsService } from '../../../goodplace/listings/listings.service';
import type {
  AddMeetingListingDto,
  MeetingFieldsWithMeetAtDto,
} from '../../../goodplace/meetings/dto/meeting.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { GoodplaceMeetingsService } from '../../../goodplace/meetings/meetings.service';
import { assertStatus, assertUpdatedAt } from '../choidolsang/dandelion-choidolsang.actions';
import { DandelionError } from '../dandelion-errors';
import type {
  DandelionContractStatusDto,
  DandelionCreateContractDto,
  DandelionUpdateContractDto,
} from '../dto/dandelion-goodplace-contract.dto';
import type { DandelionUpdateCustomerDto } from '../dto/dandelion-goodplace-customer.dto';
import type { DandelionUpdateListingDto } from '../dto/dandelion-goodplace-listing.dto';
import type {
  DandelionAddMeetingScheduleDto,
  DandelionCreateMeetingDto,
  DandelionResumeMeetingDto,
  DandelionStopMeetingDto,
  DandelionUpdateMeetingDto,
  DandelionUpdateMeetingRecordDto,
  DandelionUpdateMeetingScheduleDto,
} from '../dto/dandelion-goodplace-meeting.dto';

type Result<T> = { data: T; targetId?: string };

function notFound(resource: string): DandelionError {
  return new DandelionError('NOT_FOUND', { resource });
}

/** 서비스가 돌려준 기록 목록에서 이번에 새로 생긴 기록 id. 없으면 null. */
function addedRecordId(records: { id: string }[], known: Set<string>): string | null {
  return records.find((record) => !known.has(record.id))?.id ?? null;
}

// ─── 입력 항목만 골라 서비스에 넘긴다(연동 전용 필드는 넘기지 않는다) ───

function customerFields(input: CustomerDto): CustomerDto {
  return { memo: input.memo, name: input.name, phone: input.phone };
}

function listingFields(input: ListingDto): ListingDto {
  return {
    address: input.address,
    areaM2: input.areaM2,
    clientName: input.clientName,
    clientPhone: input.clientPhone,
    deposit: input.deposit,
    features: input.features,
    floor: input.floor,
    hasParking: input.hasParking,
    name: input.name,
    premium: input.premium,
    rent: input.rent,
    restroomCount: input.restroomCount,
  };
}

function meetingFields(input: MeetingFieldsWithMeetAtDto): MeetingFieldsWithMeetAtDto {
  return {
    desiredBusiness: input.desiredBusiness,
    desiredFloor: input.desiredFloor,
    desiredPyeongMax: input.desiredPyeongMax,
    desiredPyeongMin: input.desiredPyeongMin,
    desiredRent: input.desiredRent,
    inflowSource: input.inflowSource,
    inflowSourceDetail: input.inflowSourceDetail,
    interestArea: input.interestArea,
    maxDeposit: input.maxDeposit,
    maxPremium: input.maxPremium,
    meetAt: input.meetAt,
    title: input.title,
  };
}

function contractFields(input: ContractFieldsDto): ContractFieldsDto {
  return {
    balance: input.balance,
    balanceDueOn: input.balanceDueOn,
    commission: input.commission,
    contractedOn: input.contractedOn,
    deposit: input.deposit,
    downPayment: input.downPayment,
    isMyClient: input.isMyClient,
    isMyListing: input.isMyListing,
    landlordName: input.landlordName,
    landlordPhone: input.landlordPhone,
    landlordSameAsClient: input.landlordSameAsClient,
    leaseEndOn: input.leaseEndOn,
    leaseStartOn: input.leaseStartOn,
    premium: input.premium,
    rent: input.rent,
    specialTerms: input.specialTerms,
  };
}

@Injectable()
export class DandelionGoodplaceActions {
  constructor(
    private readonly customers: GoodplaceCustomersService,
    private readonly listings: GoodplaceListingsService,
    private readonly meetings: GoodplaceMeetingsService,
    private readonly contracts: GoodplaceContractsService,
  ) {}

  // ─── 잠금 ───

  /** 고객 행을 잠그고 읽는다. 없으면 404. */
  private async lockCustomer(tx: Transaction, customerId: string) {
    await tx.$executeRaw`SELECT 1 FROM "goodplace"."customers" WHERE "id" = ${customerId}::uuid FOR UPDATE`;
    const customer = await tx.goodplaceCustomer.findUnique({
      select: { code: true, id: true, updatedAt: true },
      where: { id: customerId },
    });

    if (!customer) {
      throw notFound('customer');
    }

    return customer;
  }

  /** 매물 행을 잠그고 읽는다. 없으면 404. */
  private async lockListing(tx: Transaction, listingId: string) {
    await lockRow(tx, 'listings', listingId);
    const listing = await tx.goodplaceListing.findUnique({
      select: { code: true, id: true, status: true, updatedAt: true },
      where: { id: listingId },
    });

    if (!listing) {
      throw notFound('listing');
    }

    return listing;
  }

  /** 미팅 행을 잠그고 읽는다. 없으면 404. 미팅을 바꾸는 작업은 모두 미팅부터 잠근다. */
  private async lockMeeting(tx: Transaction, meetingId: string) {
    await lockRow(tx, 'meetings', meetingId);
    const meeting = await tx.goodplaceMeeting.findUnique({
      select: { code: true, id: true, status: true, updatedAt: true },
      where: { id: meetingId },
    });

    if (!meeting) {
      throw notFound('meeting');
    }

    return meeting;
  }

  /** 미팅 → 계약 순서로 잠그고 계약을 읽는다(서비스와 같은 순서). 없으면 404. */
  private async lockContract(tx: Transaction, contractId: string) {
    const head = await tx.goodplaceContract.findUnique({
      select: { meetingId: true },
      where: { id: contractId },
    });

    if (!head) {
      throw notFound('contract');
    }

    await lockRow(tx, 'meetings', head.meetingId);
    await lockRow(tx, 'contracts', contractId);

    return tx.goodplaceContract.findUniqueOrThrow({
      select: { id: true, listingId: true, meetingId: true, status: true, updatedAt: true },
      where: { id: contractId },
    });
  }

  private recordIds(tx: Transaction, meetingId: string) {
    return tx.goodplaceMeetingRecord
      .findMany({ select: { id: true }, where: { meetingId } })
      .then((records) => new Set(records.map((record) => record.id)));
  }

  private meetingStatus(tx: Transaction, meetingId: string) {
    return tx.goodplaceMeeting
      .findUniqueOrThrow({ select: { status: true }, where: { id: meetingId } })
      .then((meeting) => meeting.status);
  }

  private listingStatus(tx: Transaction, listingId: string) {
    return tx.goodplaceListing
      .findUniqueOrThrow({ select: { status: true }, where: { id: listingId } })
      .then((listing) => listing.status);
  }

  /** 이번에 더한 일정 id: 같은 미팅에 같은 시각 일정은 하나뿐이라 시각으로 찾는다. */
  private scheduleAt(tx: Transaction, meetingId: string, meetAt: string) {
    return tx.goodplaceMeetingSchedule.findUniqueOrThrow({
      select: { id: true, meetAt: true, updatedAt: true },
      // biome-ignore lint/style/useNamingConvention: Prisma compound key name.
      where: { meetingId_meetAt: { meetAt: new Date(meetAt), meetingId } },
    });
  }

  private recordUpdatedAt(tx: Transaction, recordId: string) {
    return tx.goodplaceMeetingRecord
      .findUniqueOrThrow({ select: { updatedAt: true }, where: { id: recordId } })
      .then((record) => record.updatedAt.toISOString());
  }

  // ─── 고객 ───

  /**
   * G1 고객 추가. 같은 연락처의 고객이 있으면 같은 트랜잭션에서 먼저 찾아 409 ALREADY_EXISTS를 낸다
   * (insert가 유일 제약에 걸리면 그 트랜잭션을 더 쓸 수 없다. 동시 요청은 서비스의 409로 전체 롤백된다).
   */
  async createCustomer(tx: Transaction, input: CustomerDto) {
    const existing = await tx.goodplaceCustomer.findUnique({
      select: { id: true },
      where: { phone: input.phone },
    });

    if (existing) {
      throw new DandelionError('ALREADY_EXISTS', { customerId: existing.id });
    }

    const customer = await this.customers.create(customerFields(input), tx);

    return {
      data: { code: customer.code, customerId: customer.id, updatedAt: customer.updatedAt },
      targetId: customer.id,
    } satisfies Result<unknown>;
  }

  /** G2 고객 수정(전체 교체). 연락처가 다른 고객과 겹치면 409 ALREADY_EXISTS. */
  async updateCustomer(tx: Transaction, customerId: string, input: DandelionUpdateCustomerDto) {
    const current = await this.lockCustomer(tx, customerId);
    assertUpdatedAt(current.updatedAt, input.expectedUpdatedAt);

    const other = await tx.goodplaceCustomer.findFirst({
      select: { id: true },
      where: { id: { not: customerId }, phone: input.phone },
    });

    if (other) {
      throw new DandelionError('ALREADY_EXISTS', { customerId: other.id });
    }

    const customer = await this.customers.update(current.code, customerFields(input), tx);

    return {
      data: { code: customer.code, customerId: customer.id, updatedAt: customer.updatedAt },
    } satisfies Result<unknown>;
  }

  // ─── 매물 ───

  /** G3 매물 추가(상태는 계약가능으로 시작) */
  async createListing(tx: Transaction, input: ListingDto) {
    const listing = await this.listings.create(listingFields(input), tx);

    return {
      data: {
        code: listing.code,
        listingId: listing.id,
        status: listing.status,
        updatedAt: listing.updatedAt,
      },
      targetId: listing.id,
    } satisfies Result<unknown>;
  }

  /** G4 매물 수정(전체 교체). 상태는 바꾸지 않는다. */
  async updateListing(tx: Transaction, listingId: string, input: DandelionUpdateListingDto) {
    const current = await this.lockListing(tx, listingId);
    assertUpdatedAt(current.updatedAt, input.expectedUpdatedAt);

    const listing = await this.listings.update(current.code, listingFields(input), tx);

    return {
      data: {
        code: listing.code,
        listingId: listing.id,
        status: listing.status,
        updatedAt: listing.updatedAt,
      },
    } satisfies Result<unknown>;
  }

  // ─── 미팅 ───

  /**
   * G5 미팅 추가. 고객 UUID를 고객 번호로 바꿔 넘긴다. 첫 미팅 일시로 첫 일정을 함께 만든다.
   * 미팅 내용이 있으면 첫 기록이 되고, 없으면 recordId = null.
   */
  async createMeeting(tx: Transaction, input: DandelionCreateMeetingDto) {
    const customer = await tx.goodplaceCustomer.findUnique({
      select: { code: true },
      where: { id: input.customerId },
    });

    if (!customer) {
      throw notFound('customer');
    }

    const meeting = await this.meetings.create(
      { ...meetingFields(input), content: input.content ?? null, customerCode: customer.code },
      tx,
    );

    return {
      data: {
        code: meeting.code,
        meetingId: meeting.id,
        recordId: meeting.records[0]?.id ?? null,
        scheduleId: meeting.schedules[0]?.id ?? null,
        status: meeting.status,
        updatedAt: meeting.updatedAt,
      },
      targetId: meeting.id,
    } satisfies Result<unknown>;
  }

  /**
   * G6 미팅 수정(전체 교체, 선택 항목은 null이면 비운다). 고객과 상태는 바꾸지 않는다. 평수 범위가 뒤집히면 422.
   * meetAt이 지금 첫 미팅 일시와 다르면 첫 일정 시각을 그 값으로 고친다(ADR-0026 결정 7).
   * 그때 진행중단 미팅이면 409 STATE_CHANGED, 같은 시각 일정이 이미 있으면 409 ALREADY_EXISTS.
   */
  async updateMeeting(tx: Transaction, meetingId: string, input: DandelionUpdateMeetingDto) {
    const current = await this.lockMeeting(tx, meetingId);
    assertUpdatedAt(current.updatedAt, input.expectedUpdatedAt);

    const meeting = await this.meetings.updateWithFirstMeetAt(
      current.code,
      meetingFields(input),
      tx,
    );

    return {
      data: {
        code: meeting.code,
        meetingId: meeting.id,
        status: meeting.status,
        updatedAt: meeting.updatedAt,
      },
    } satisfies Result<unknown>;
  }

  /**
   * G17 미팅 일정 더하기. 지난 시각도 된다. 진행중단 미팅은 409 STATE_CHANGED,
   * 같은 미팅에 같은 시각 일정이 있으면 409 ALREADY_EXISTS(서비스가 먼저 찾아 낸다).
   */
  async addMeetingSchedule(
    tx: Transaction,
    meetingId: string,
    input: DandelionAddMeetingScheduleDto,
  ) {
    const meeting = await this.lockMeeting(tx, meetingId);
    await this.meetings.addSchedule(meeting.code, { meetAt: input.meetAt, memo: input.memo }, tx);
    const schedule = await this.scheduleAt(tx, meetingId, input.meetAt);

    return {
      data: {
        meetAt: schedule.meetAt.toISOString(),
        meetingId,
        scheduleId: schedule.id,
        updatedAt: schedule.updatedAt.toISOString(),
      },
    } satisfies Result<unknown>;
  }

  /**
   * G18 미팅 일정 고치기(전체 교체). 다른 미팅의 일정 id면 404 schedule, 낡은 expectedUpdatedAt은 409 STATE_CHANGED.
   * 진행중단 미팅은 409 STATE_CHANGED, 같은 시각 일정이 있으면 409 ALREADY_EXISTS.
   */
  async updateMeetingSchedule(
    tx: Transaction,
    meetingId: string,
    scheduleId: string,
    input: DandelionUpdateMeetingScheduleDto,
  ) {
    const meeting = await this.lockMeeting(tx, meetingId);
    await lockRow(tx, 'meeting_schedules', scheduleId);
    const schedule = await tx.goodplaceMeetingSchedule.findFirst({
      select: { updatedAt: true },
      where: { id: scheduleId, meetingId },
    });

    if (!schedule) {
      throw notFound('schedule');
    }

    assertUpdatedAt(schedule.updatedAt, input.expectedUpdatedAt);

    await this.meetings.updateSchedule(
      meeting.code,
      scheduleId,
      { meetAt: input.meetAt, memo: input.memo },
      tx,
    );
    const updated = await tx.goodplaceMeetingSchedule.findUniqueOrThrow({
      select: { meetAt: true, updatedAt: true },
      where: { id: scheduleId },
    });

    return {
      data: {
        meetAt: updated.meetAt.toISOString(),
        meetingId,
        scheduleId,
        updatedAt: updated.updatedAt.toISOString(),
      },
    } satisfies Result<unknown>;
  }

  /** G7 미팅 기록 추가. 관련 매물은 그 미팅의 미팅 매물이어야 한다(아니면 422). */
  async addMeetingRecord(tx: Transaction, meetingId: string, input: LogRecordDto) {
    const meeting = await this.lockMeeting(tx, meetingId);
    const known = await this.recordIds(tx, meetingId);
    const detail = await this.meetings.addRecord(
      meeting.code,
      { content: input.content, listingId: input.listingId, recordedOn: input.recordedOn },
      tx,
    );
    const recordId = addedRecordId(detail.records, known);

    return {
      data: {
        meetingId,
        recordId,
        updatedAt: recordId ? await this.recordUpdatedAt(tx, recordId) : null,
      },
    } satisfies Result<unknown>;
  }

  /** G8 미팅 기록 수정(전체 교체, listingId 키 필수). 다른 미팅의 기록 id면 404 record. */
  async updateMeetingRecord(
    tx: Transaction,
    meetingId: string,
    recordId: string,
    input: DandelionUpdateMeetingRecordDto,
  ) {
    const meeting = await this.lockMeeting(tx, meetingId);
    await tx.$executeRaw`SELECT 1 FROM "goodplace"."meeting_records" WHERE "id" = ${recordId}::uuid FOR UPDATE`;
    const record = await tx.goodplaceMeetingRecord.findFirst({
      select: { updatedAt: true },
      where: { id: recordId, meetingId },
    });

    if (!record) {
      throw notFound('record');
    }

    assertUpdatedAt(record.updatedAt, input.expectedUpdatedAt);

    await this.meetings.updateRecord(
      meeting.code,
      recordId,
      { content: input.content, listingId: input.listingId, recordedOn: input.recordedOn },
      tx,
    );

    return {
      data: { meetingId, recordId, updatedAt: await this.recordUpdatedAt(tx, recordId) },
    } satisfies Result<unknown>;
  }

  /**
   * G9 미팅 매물 더하기. 이미 있는 매물이면 아무것도 바꾸지 않고 added: false.
   * 계약중·계약완료된 매물은 409 STATE_CHANGED(서비스 규칙).
   */
  async addMeetingListing(tx: Transaction, meetingId: string, input: AddMeetingListingDto) {
    const meeting = await this.lockMeeting(tx, meetingId);
    const listing = await tx.goodplaceListing.findUnique({
      select: { id: true },
      where: { id: input.listingId },
    });

    if (!listing) {
      throw notFound('listing');
    }

    const existing = await tx.goodplaceMeetingListing.findUnique({
      select: { listingId: true },
      // biome-ignore lint/style/useNamingConvention: Prisma compound key name.
      where: { meetingId_listingId: { listingId: listing.id, meetingId } },
    });

    await this.meetings.addListing(meeting.code, listing.id, tx);

    return {
      data: {
        added: !existing,
        listingId: listing.id,
        listingStatus: await this.listingStatus(tx, listing.id),
        meetingId,
      },
    } satisfies Result<unknown>;
  }

  /**
   * G10 미팅 매물 빼기. 연결 행(meeting_listings)만 물리 삭제한다. 매물과, 이 매물을 관련 매물로 남긴 기록은 그대로다.
   * 계약이 걸린 매물은 409, 미팅 매물이 아니면 404 meetingListing.
   * 사람이 확정해야 함: 데이터 삭제(연결 행 물리 삭제, ADR-0022 G-5).
   */
  async removeMeetingListing(tx: Transaction, meetingId: string, listingId: string) {
    const meeting = await this.lockMeeting(tx, meetingId);

    await this.meetings.removeListing(meeting.code, listingId, tx);

    return {
      data: { listingId, listingStatus: await this.listingStatus(tx, listingId), meetingId },
    } satisfies Result<unknown>;
  }

  /** G11 미팅 중단(meeting·contract_cancelled → stopped). 사유가 새 기록으로 남는다. */
  async stopMeeting(tx: Transaction, meetingId: string, input: DandelionStopMeetingDto) {
    const meeting = await this.lockMeeting(tx, meetingId);
    assertStatus(meeting.status, input.expectedStatus);

    if (!CONTRACTABLE_MEETING_STATUSES.includes(meeting.status)) {
      throw new DandelionError('INVALID_TRANSITION', { currentStatus: meeting.status });
    }

    const known = await this.recordIds(tx, meetingId);
    const detail = await this.meetings.stop(meeting.code, input.reason, tx);

    return {
      data: {
        code: detail.code,
        meetingId,
        recordId: addedRecordId(detail.records, known),
        status: detail.status,
      },
    } satisfies Result<unknown>;
  }

  /** G12 미팅 재개(stopped → 계약에 따라 다시 계산한 상태). 사유가 새 기록으로 남는다. */
  async resumeMeeting(tx: Transaction, meetingId: string, input: DandelionResumeMeetingDto) {
    const meeting = await this.lockMeeting(tx, meetingId);
    assertStatus(meeting.status, input.expectedStatus);

    if (meeting.status !== 'stopped') {
      throw new DandelionError('INVALID_TRANSITION', { currentStatus: meeting.status });
    }

    const known = await this.recordIds(tx, meetingId);
    const detail = await this.meetings.resume(meeting.code, input.reason, tx);

    return {
      data: {
        code: detail.code,
        meetingId,
        recordId: addedRecordId(detail.records, known),
        status: detail.status,
      },
    } satisfies Result<unknown>;
  }

  // ─── 계약 (사람이 확정해야 함: 돈, 수입 반영) ───

  /**
   * G13 계약 진행. 되돌릴 수 없다(취소만 된다). 예정 수입에 들어간다.
   * 미팅에 계약중·계약완료 계약이 있으면 409 ALREADY_EXISTS, 미팅 상태가 다르면 409 STATE_CHANGED,
   * 매물이 계약중·계약완료면 409 STATE_CHANGED(서비스 규칙). 미팅 매물에 없던 매물이면 함께 더한다.
   */
  async createContract(tx: Transaction, input: DandelionCreateContractDto) {
    const meeting = await this.lockMeeting(tx, input.meetingId);
    const active = await tx.goodplaceContract.findFirst({
      select: { id: true },
      where: { meetingId: meeting.id, status: { in: ['contracting', 'completed'] } },
    });

    if (active) {
      throw new DandelionError('ALREADY_EXISTS', { contractId: active.id });
    }

    assertStatus(meeting.status, input.expectedMeetingStatus);

    const listing = await tx.goodplaceListing.findUnique({
      select: { id: true },
      where: { id: input.listingId },
    });

    if (!listing) {
      throw notFound('listing');
    }

    const contract = await this.contracts.create(
      { ...contractFields(input), listingId: listing.id, meetingCode: meeting.code },
      tx,
    );

    return {
      data: {
        contractId: contract.id,
        listingId: listing.id,
        listingStatus: await this.listingStatus(tx, listing.id),
        meetingId: meeting.id,
        meetingStatus: await this.meetingStatus(tx, meeting.id),
        status: contract.status,
      },
      targetId: contract.id,
    } satisfies Result<unknown>;
  }

  /** G14 계약 수정(전체 교체). 계약중(contracting)일 때만 되고, 아니면 409 STATE_CHANGED(ADR-0022 4-2). */
  async updateContract(tx: Transaction, contractId: string, input: DandelionUpdateContractDto) {
    const current = await this.lockContract(tx, contractId);
    assertUpdatedAt(current.updatedAt, input.expectedUpdatedAt);

    if (current.status !== 'contracting') {
      throw new DandelionError('STATE_CHANGED', { currentStatus: current.status });
    }

    const contract = await this.contracts.update(contractId, contractFields(input), tx);

    return {
      data: { contractId: contract.id, status: contract.status, updatedAt: contract.updatedAt },
    } satisfies Result<unknown>;
  }

  /**
   * G15 계약완료(contracting → completed, 확정 수입), G16 계약취소(contracting·completed → cancelled, 수입에서 빠짐).
   * 둘 다 되돌릴 수 없다. 완료 뒤 취소는 미팅 기록 앞에 `[계약완료 뒤 취소] `가 붙는다(ADR-0019, 서비스 동작).
   */
  async changeContractStatus(
    tx: Transaction,
    contractId: string,
    input: DandelionContractStatusDto,
  ) {
    const current = await this.lockContract(tx, contractId);
    assertStatus(current.status, input.expectedStatus);

    const allowed =
      input.status === 'completed'
        ? current.status === 'contracting'
        : current.status === 'contracting' || current.status === 'completed';

    if (!allowed) {
      throw new DandelionError('INVALID_TRANSITION', { currentStatus: current.status });
    }

    const known = await this.recordIds(tx, current.meetingId);
    const contract =
      input.status === 'completed'
        ? await this.contracts.complete(contractId, tx)
        : await this.contracts.cancel(contractId, input.reason!, tx);
    const base = {
      contractId: contract.id,
      listingId: current.listingId,
      listingStatus: await this.listingStatus(tx, current.listingId),
      meetingId: current.meetingId,
      meetingStatus: await this.meetingStatus(tx, current.meetingId),
      status: contract.status,
    };

    return {
      data:
        input.status === 'completed'
          ? { ...base, completedAt: contract.completedAt }
          : {
              ...base,
              cancelledAt: contract.cancelledAt,
              recordId: addedRecordId(contract.history, known),
            },
    } satisfies Result<unknown>;
  }
}
