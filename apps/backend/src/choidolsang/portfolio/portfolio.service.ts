import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Transaction } from '../../common/transaction';
import type { ChoidolsangPortfolioImage, Prisma } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import type { MediaConfig } from './media-config';
import {
  fileNameOf,
  ogFileName,
  originalKey,
  parsePublicFileName,
  publicKey,
  variantFileName,
} from './media-keys';
import type { MediaStorage, StoredObject } from './media-storage';
import {
  buildSlots,
  type PortfolioCatalog,
  type SlotDefinition,
  UPLOAD_FORMATS_TEXT,
  UPLOAD_MAX_BYTES,
  UPLOAD_MAX_TEXT,
} from './portfolio-catalog';
import {
  ImageRejectedError,
  type ImageRejection,
  ImageWorkQueue,
  makeOgImage,
  type ProcessedImage,
  processImage,
} from './portfolio-image';
import {
  imageKeys,
  MediaUrls,
  type PhotoRow,
  type PortfolioPhotoView,
  type PublicPortfolioView,
  readVariants,
  type SlotDetailView,
  type SlotListView,
  type UnlistedSlotSummaryView,
  unlistedSlotKind,
  unlistedSlotName,
  unlistedSlotTitle,
  type VariantRecord,
} from './portfolio-views';

// 초이돌상 포트폴리오 사진 관리 (ADR-0031). 사람이 확정해야 함: 사진 삭제·바꾸기 때 파일을 바로 지운다(결정 4).
// - 자리 키는 카탈로그에 있는 것만 받는다(없으면 404). 목록에서 빠진 자리의 사진은 삭제만 된다.
// - 변환은 요청 안에서 한 장씩(ImageWorkQueue). DB 트랜잭션 밖에서 변환·파일 쓰기를 하고, 실패하면 쓴 파일을 지운다.
// - 같은 자리의 쓰기는 트랜잭션 잠금(pg_advisory_xact_lock)으로 줄 세워 순서·장수가 어긋나지 않게 한다.
// - 지운 사진의 파일은 커밋 뒤에 지운다. 파일 삭제가 실패해도 화면 동작은 성공이고 로그만 남긴다.

export const PORTFOLIO_CATALOG = Symbol('PORTFOLIO_CATALOG');
export const MEDIA_CONFIG = Symbol('MEDIA_CONFIG');
export const MEDIA_STORAGE = Symbol('MEDIA_STORAGE');

/** 올리거나 고친 관리자 (admin 스키마와 외래키 없이 id·이름만 남긴다) */
export type PortfolioActor = { id: string; name: string } | null;

export type UploadedFile = { buffer: Buffer };

export type PhotoUpdate = { alt?: string | null; focalX?: number; focalY?: number };

export type PublicMedia = StoredObject & { contentType: string; etag: string };

const REJECTION_MESSAGES: Record<ImageRejection, string> = {
  'too-large': 'Image has too many pixels',
  'too-small': 'Image is too small',
  unsupported: 'Unsupported image format',
};

const PHOTO_INCLUDE = { image: true, mobileImage: true } as const;

/** 자리 잠금 안에서 순서를 다시 매길 때 잠깐 비켜 두는 값 (순서는 많아야 40) */
const POSITION_SHIFT = 10_000;

type WrittenImage = {
  image: Prisma.ChoidolsangPortfolioImageUncheckedCreateInput & { id: string };
  keys: string[];
};

function slotNotFound() {
  return new NotFoundException('Slot not found');
}

function photoNotFound() {
  return new NotFoundException('Photo not found');
}

function cleanAlt(alt: string | null | undefined): string | null | undefined {
  if (alt === undefined) {
    return undefined;
  }

  const trimmed = (alt ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

@Injectable()
export class ChoidolsangPortfolioService {
  private readonly logger = new Logger(ChoidolsangPortfolioService.name);
  private readonly slots: SlotDefinition[];
  private readonly slotByKey: Map<string, SlotDefinition>;
  private readonly urls: MediaUrls;
  private readonly queue = new ImageWorkQueue();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PORTFOLIO_CATALOG) private readonly catalog: PortfolioCatalog,
    @Inject(MEDIA_CONFIG) private readonly config: MediaConfig,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage | null,
  ) {
    this.slots = buildSlots(catalog);
    this.slotByKey = new Map(this.slots.map((slot) => [slot.key, slot]));
    this.urls = new MediaUrls(config.publicBaseUrl);
  }

  // ------------------------------------------------------------ 읽기 (관리자)

  async listSlots(): Promise<SlotListView> {
    const photos = await this.prisma.choidolsangPortfolioPhoto.findMany({
      include: PHOTO_INCLUDE,
      orderBy: [{ slotKey: 'asc' }, { position: 'asc' }],
    });
    const bySlot = new Map<string, PhotoRow[]>();

    for (const photo of photos) {
      bySlot.set(photo.slotKey, [...(bySlot.get(photo.slotKey) ?? []), photo]);
    }

    const slots = this.slots.map((slot) => {
      const items = bySlot.get(slot.key) ?? [];

      return {
        count: items.length,
        cover: items[0] ? this.urls.thumb(items[0]) : null,
        fallbackNote: slot.fallbackNote,
        group: slot.group,
        key: slot.key,
        kind: slot.kind,
        listSubtitle: slot.listSubtitle,
        maxCount: slot.maxCount,
        name: slot.name,
        previewRatio: slot.previewRatio,
      };
    });
    const unlistedSlots: UnlistedSlotSummaryView[] = [...bySlot.entries()]
      .filter(([key]) => !this.slotByKey.has(key))
      .map(([key, items]) => ({
        count: items.length,
        cover: this.urls.thumb(items[0]),
        key,
        kind: unlistedSlotKind(key),
        name: unlistedSlotName(key),
      }));

    return { slots, storageEnabled: this.storage !== null, unlistedSlots };
  }

  async getSlot(key: string): Promise<SlotDetailView> {
    const slot = this.slotByKey.get(key) ?? null;
    const photos = await this.findSlotPhotos(key);

    if (!slot && photos.length === 0) {
      throw slotNotFound();
    }

    return this.slotDetail(key, slot, photos);
  }

  // ------------------------------------------------------------ 올리기·바꾸기

  async addPhoto(
    key: string,
    file: UploadedFile,
    actor: PortfolioActor,
  ): Promise<PortfolioPhotoView> {
    const slot = this.requireListedSlot(key);
    const storage = this.requireStorage();
    // 변환 전에 한 번 보고(빨리 거절), 저장할 때 잠금 안에서 다시 본다.
    this.assertRoom(
      slot,
      await this.prisma.choidolsangPortfolioPhoto.count({ where: { slotKey: key } }),
    );
    const written = await this.convertAndStore(
      storage,
      file,
      actor,
      slot.makesOg ? [50, 50] : null,
    );

    try {
      const photoId = await this.prisma.$transaction(async (tx) => {
        await this.lockSlot(tx, key);
        const existing = await tx.choidolsangPortfolioPhoto.findMany({
          orderBy: { position: 'desc' },
          select: { position: true },
          where: { slotKey: key },
        });
        this.assertRoom(slot, existing.length);
        await tx.choidolsangPortfolioImage.create({ data: written.image });
        const photo = await tx.choidolsangPortfolioPhoto.create({
          data: {
            createdById: actor?.id ?? null,
            createdByName: actor?.name ?? null,
            imageId: written.image.id,
            position: (existing[0]?.position ?? 0) + 1,
            slotKey: key,
          },
        });
        return photo.id;
      });

      return this.photoView(photoId);
    } catch (error) {
      await this.deleteFiles(written.keys, 'failed upload');
      throw error;
    }
  }

  /** 사진 파일만 바꾼다. 대체 텍스트·초점·순서는 그대로 (결정 4). */
  async replaceImage(
    photoId: string,
    file: UploadedFile,
    actor: PortfolioActor,
  ): Promise<PortfolioPhotoView> {
    const current = await this.findPhoto(photoId);
    const slot = this.requireListedSlot(current.slotKey);
    const storage = this.requireStorage();
    const focal: [number, number] | null = slot.makesOg ? [current.focalX, current.focalY] : null;
    const written = await this.convertAndStore(storage, file, actor, focal);
    let oldImage: ChoidolsangPortfolioImage;

    try {
      oldImage = await this.prisma.$transaction(async (tx) => {
        const photo = await tx.choidolsangPortfolioPhoto.findUnique({
          include: { image: true },
          where: { id: photoId },
        });

        if (!photo) {
          throw photoNotFound();
        }

        await tx.choidolsangPortfolioImage.create({ data: written.image });
        await tx.choidolsangPortfolioPhoto.update({
          data: { imageId: written.image.id, ...this.updatedBy(actor) },
          where: { id: photoId },
        });
        await tx.choidolsangPortfolioImage.delete({ where: { id: photo.image.id } });
        return photo.image;
      });
    } catch (error) {
      await this.deleteFiles(written.keys, 'failed replace');
      throw error;
    }

    await this.deleteFiles(imageKeys(oldImage), 'replaced image');
    return this.photoView(photoId);
  }

  /** 모바일 사진 올리기·바꾸기 (home-feature만) */
  async putMobileImage(
    photoId: string,
    file: UploadedFile,
    actor: PortfolioActor,
  ): Promise<PortfolioPhotoView> {
    const current = await this.findPhoto(photoId);
    const slot = this.requireListedSlot(current.slotKey);

    if (!slot.mobile) {
      throw new BadRequestException('Mobile image is only for home-feature');
    }

    const storage = this.requireStorage();
    const written = await this.convertAndStore(storage, file, actor, null);
    let oldImage: ChoidolsangPortfolioImage | null;

    try {
      oldImage = await this.prisma.$transaction(async (tx) => {
        const photo = await tx.choidolsangPortfolioPhoto.findUnique({
          include: { mobileImage: true },
          where: { id: photoId },
        });

        if (!photo) {
          throw photoNotFound();
        }

        await tx.choidolsangPortfolioImage.create({ data: written.image });
        await tx.choidolsangPortfolioPhoto.update({
          data: { mobileImageId: written.image.id, ...this.updatedBy(actor) },
          where: { id: photoId },
        });

        if (photo.mobileImage) {
          await tx.choidolsangPortfolioImage.delete({ where: { id: photo.mobileImage.id } });
        }

        return photo.mobileImage;
      });
    } catch (error) {
      await this.deleteFiles(written.keys, 'failed mobile upload');
      throw error;
    }

    if (oldImage) {
      await this.deleteFiles(imageKeys(oldImage), 'replaced mobile image');
    }

    return this.photoView(photoId);
  }

  async deleteMobileImage(photoId: string, actor: PortfolioActor): Promise<PortfolioPhotoView> {
    const removed = await this.prisma.$transaction(async (tx) => {
      const photo = await tx.choidolsangPortfolioPhoto.findUnique({
        include: { mobileImage: true },
        where: { id: photoId },
      });

      if (!photo) {
        throw photoNotFound();
      }

      if (!photo.mobileImage) {
        throw new NotFoundException('Mobile image not found');
      }

      await tx.choidolsangPortfolioPhoto.update({
        data: { mobileImageId: null, ...this.updatedBy(actor) },
        where: { id: photoId },
      });
      await tx.choidolsangPortfolioImage.delete({ where: { id: photo.mobileImage.id } });
      return photo.mobileImage;
    });

    await this.deleteFiles(imageKeys(removed), 'deleted mobile image');
    return this.photoView(photoId);
  }

  // ------------------------------------------------------------ 설명·초점·순서

  async updatePhoto(
    photoId: string,
    input: PhotoUpdate,
    actor: PortfolioActor,
  ): Promise<PortfolioPhotoView> {
    const current = await this.findPhoto(photoId);
    const slot = this.requireListedSlot(current.slotKey);
    const alt = cleanAlt(input.alt);

    if (!slot.hasAlt && alt) {
      throw new BadRequestException('This slot does not use alt text');
    }

    const focalX = input.focalX ?? current.focalX;
    const focalY = input.focalY ?? current.focalY;
    const focalChanged = focalX !== current.focalX || focalY !== current.focalY;
    // 공유 미리보기를 만드는 자리는 초점이 바뀌면 og 파일을 새 키로 다시 만든다(결정 7).
    const newOgKey =
      slot.makesOg && focalChanged ? await this.rebuildOg(current.image, focalX, focalY) : null;
    let oldOgKey: string | null = null;

    try {
      await this.prisma.$transaction(async (tx) => {
        const photo = await tx.choidolsangPortfolioPhoto.findUnique({
          include: { image: true },
          where: { id: photoId },
        });

        if (!photo) {
          throw photoNotFound();
        }

        await tx.choidolsangPortfolioPhoto.update({
          data: {
            ...(alt === undefined ? {} : { alt: slot.hasAlt ? alt : null }),
            focalX,
            focalY,
            ...this.updatedBy(actor),
          },
          where: { id: photoId },
        });

        if (newOgKey && newOgKey !== photo.image.ogKey) {
          oldOgKey = photo.image.ogKey;
          await tx.choidolsangPortfolioImage.update({
            data: { ogKey: newOgKey },
            where: { id: photo.image.id },
          });
        }
      });
    } catch (error) {
      if (newOgKey && newOgKey !== current.image.ogKey) {
        await this.deleteFiles([newOgKey], 'failed focal update');
      }

      throw error;
    }

    if (oldOgKey) {
      await this.deleteFiles([oldOgKey], 'replaced share image');
    }

    return this.photoView(photoId);
  }

  /** 묶음 자리의 사진 전부를 새 순서로. 빠지거나 남는 id가 있으면 400 */
  async reorder(key: string, photoIds: string[]): Promise<SlotDetailView> {
    const slot = this.requireListedSlot(key);

    if (slot.kind !== 'group') {
      throw new BadRequestException('Only group slots can be reordered');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.lockSlot(tx, key);
      const current = await tx.choidolsangPortfolioPhoto.findMany({
        select: { id: true },
        where: { slotKey: key },
      });
      const currentIds = new Set(current.map((photo) => photo.id));
      const sameSet =
        new Set(photoIds).size === photoIds.length &&
        photoIds.length === currentIds.size &&
        photoIds.every((id) => currentIds.has(id));

      if (!sameSet) {
        throw new BadRequestException('photoIds must list every photo of the slot once');
      }

      await this.renumber(tx, key, photoIds);
    });

    return this.getSlot(key);
  }

  // ------------------------------------------------------------ 삭제

  /** 사진 지우기. 사진 행과 이미지 행(모바일 포함)을 지우고, 커밋 뒤 파일을 지운다(결정 4). 사람이 확정해야 함. */
  async deletePhoto(photoId: string): Promise<void> {
    const removed = await this.prisma.$transaction(async (tx) => {
      const photo = await tx.choidolsangPortfolioPhoto.findUnique({
        include: PHOTO_INCLUDE,
        where: { id: photoId },
      });

      if (!photo) {
        throw photoNotFound();
      }

      await this.lockSlot(tx, photo.slotKey);
      await tx.choidolsangPortfolioPhoto.delete({ where: { id: photoId } });
      const images = [photo.image, ...(photo.mobileImage ? [photo.mobileImage] : [])];
      await tx.choidolsangPortfolioImage.deleteMany({
        where: { id: { in: images.map((image) => image.id) } },
      });
      // 묶음 순서를 1부터 다시 빈틈없이 매긴다.
      const rest = await tx.choidolsangPortfolioPhoto.findMany({
        orderBy: { position: 'asc' },
        select: { id: true },
        where: { slotKey: photo.slotKey },
      });
      await this.renumber(
        tx,
        photo.slotKey,
        rest.map((item) => item.id),
      );
      return images;
    });

    await this.deleteFiles(removed.flatMap(imageKeys), 'deleted photo');
  }

  // ------------------------------------------------------------ 공개 (로그인 없음, 사람이 확정해야 함)

  /** 고객 웹이 쓰는 전부. 목록에 있는 자리의 사진만, 원본 키·관리자 정보 없이 준다. */
  async getPublicPortfolio(): Promise<PublicPortfolioView> {
    const base = {
      archiveRecords: this.catalog.archiveRecords.map((record) => ({
        conceptId: record.conceptId,
        desc: record.desc,
        id: record.id,
        title: record.title,
      })),
      concepts: this.catalog.concepts.map((concept) => ({
        components: [...concept.components],
        id: concept.id,
        name: concept.name,
      })),
    };

    // 저장소가 꺼져 있으면 사진 주소가 열리지 않으므로 글만 준다(결정 11).
    if (!this.storage) {
      return { ...base, slots: {} };
    }

    const photos = await this.prisma.choidolsangPortfolioPhoto.findMany({
      include: PHOTO_INCLUDE,
      orderBy: [{ slotKey: 'asc' }, { position: 'asc' }],
      where: { slotKey: { in: this.slots.map((slot) => slot.key) } },
    });
    const slots: PublicPortfolioView['slots'] = {};

    for (const photo of photos) {
      const slot = this.slotByKey.get(photo.slotKey);

      if (slot) {
        slots[slot.key] = [...(slots[slot.key] ?? []), this.urls.publicPhoto(photo, slot)];
      }
    }

    return { ...base, slots };
  }

  /**
   * 공개 변환본 파일 하나. 파일 이름은 정해진 모양만, 키는 직접 만들어 {prefix}public/ 아래만 읽는다.
   * 이미지 행이 없거나 그 이미지의 파일이 아니면 404(지운 사진은 바로 막힌다).
   * etagOnly면 저장소를 읽지 않고 ETag만 확인한다(304 응답용).
   */
  async openPublicMedia(imageId: string, file: string): Promise<PublicMedia>;
  async openPublicMedia(
    imageId: string,
    file: string,
    etagOnly: true,
  ): Promise<{ etag: string; contentType: string }>;
  async openPublicMedia(
    imageId: string,
    file: string,
    etagOnly = false,
  ): Promise<PublicMedia | { etag: string; contentType: string }> {
    const parsed = parsePublicFileName(file);

    if (!parsed) {
      throw new BadRequestException('Invalid media file name');
    }

    const storage = this.requireStorage();
    const image = await this.prisma.choidolsangPortfolioImage.findUnique({
      select: { ogKey: true, variants: true },
      where: { id: imageId },
    });
    const key = publicKey(this.config.prefix, imageId, file);
    const owned =
      parsed.kind === 'og'
        ? image?.ogKey === key
        : readVariants(image?.variants).some((variant) => variant.key === key);

    if (!image || !owned) {
      throw new NotFoundException('Media not found');
    }

    const etag = `"${imageId}-${file}"`;

    if (etagOnly) {
      return { contentType: parsed.contentType, etag };
    }

    const object = await storage.getStream(key);

    if (!object) {
      throw new NotFoundException('Media not found');
    }

    return { ...object, contentType: parsed.contentType, etag };
  }

  // ------------------------------------------------------------ 안쪽

  private requireListedSlot(key: string): SlotDefinition {
    const slot = this.slotByKey.get(key);

    if (!slot) {
      throw slotNotFound();
    }

    return slot;
  }

  private requireStorage(): MediaStorage {
    if (!this.storage) {
      throw new ServiceUnavailableException('Media storage is not configured');
    }

    return this.storage;
  }

  private assertRoom(slot: SlotDefinition, count: number): void {
    if (count >= slot.maxCount) {
      throw new ConflictException(
        slot.kind === 'single' ? 'Slot already has a photo' : 'Slot is full',
      );
    }
  }

  private updatedBy(actor: PortfolioActor) {
    return { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  }

  private async findPhoto(photoId: string): Promise<PhotoRow> {
    const photo = await this.prisma.choidolsangPortfolioPhoto.findUnique({
      include: PHOTO_INCLUDE,
      where: { id: photoId },
    });

    if (!photo) {
      throw photoNotFound();
    }

    return photo;
  }

  private findSlotPhotos(key: string): Promise<PhotoRow[]> {
    return this.prisma.choidolsangPortfolioPhoto.findMany({
      include: PHOTO_INCLUDE,
      orderBy: { position: 'asc' },
      where: { slotKey: key },
    });
  }

  private async photoView(photoId: string): Promise<PortfolioPhotoView> {
    const photo = await this.findPhoto(photoId);
    return this.urls.photoView(photo, this.slotByKey.get(photo.slotKey) ?? null);
  }

  private slotDetail(key: string, slot: SlotDefinition | null, photos: PhotoRow[]): SlotDetailView {
    const unlistedName = slot ? null : unlistedSlotName(key);

    return {
      defaultAlt: slot?.defaultAlt ?? null,
      frames: slot?.frames ?? [],
      group: slot?.group ?? null,
      guide: slot?.guide ?? null,
      hasAlt: slot?.hasAlt ?? false,
      key,
      kind: slot?.kind ?? unlistedSlotKind(key),
      listed: slot !== null,
      maxCount: slot?.maxCount ?? photos.length,
      mobile: slot?.mobile
        ? { minimumText: slot.mobile.minimumText, recommendedText: slot.mobile.recommendedText }
        : null,
      name: slot ? slot.name : unlistedSlotTitle(unlistedSlotName(key)),
      photos: photos.map((photo) => this.urls.photoView(photo, slot)),
      previewRatio: slot?.previewRatio ?? { h: 1, w: 1 },
      storageEnabled: this.storage !== null,
      unlistedName,
      upload: {
        formatsText: UPLOAD_FORMATS_TEXT,
        maxBytes: UPLOAD_MAX_BYTES,
        maxText: UPLOAD_MAX_TEXT,
      },
    };
  }

  /** 같은 자리의 쓰기를 줄 세운다 (트랜잭션이 끝나면 풀린다) */
  private async lockSlot(tx: Transaction, key: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`choidolsang.portfolio:${key}`}))`;
  }

  /**
   * 자리 사진의 순서를 ids 순서대로 1부터 다시 매긴다. (slotKey, position) 유일 인덱스가 줄마다 바로 검사되므로
   * 먼저 모두 멀리 비켜 둔 뒤 새 값을 넣는다.
   */
  private async renumber(tx: Transaction, key: string, ids: string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }

    await tx.$executeRaw`UPDATE "choidolsang"."portfolio_photos" SET "position" = "position" + ${POSITION_SHIFT} WHERE "slotKey" = ${key}`;
    await tx.$executeRaw`UPDATE "choidolsang"."portfolio_photos" AS p SET "position" = v.ord FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS v(id, ord) WHERE p."id" = v.id AND p."slotKey" = ${key}`;
  }

  private async convert(
    buffer: Buffer,
    focal: [number, number] | null,
  ): Promise<{ processed: ProcessedImage; og: Buffer | null }> {
    try {
      return await this.queue.run(async () => {
        const processed = await processImage(buffer);
        const og = focal ? await makeOgImage(buffer, focal[0], focal[1]) : null;
        return { og, processed };
      });
    } catch (error) {
      if (error instanceof ImageRejectedError) {
        throw new BadRequestException(REJECTION_MESSAGES[error.reason]);
      }

      throw error;
    }
  }

  /** 검사·변환하고 원본·변환본(·공유용)을 저장소에 쓴다. 쓰다 실패하면 쓴 파일을 지우고 던진다. */
  private async convertAndStore(
    storage: MediaStorage,
    file: UploadedFile,
    actor: PortfolioActor,
    focal: [number, number] | null,
  ): Promise<WrittenImage> {
    const { processed, og } = await this.convert(file.buffer, focal);
    const imageId = randomUUID();
    const prefix = this.config.prefix;
    const keys: string[] = [];

    try {
      const original = originalKey(prefix, imageId, processed.extension);
      await storage.put(original, file.buffer, processed.mime);
      keys.push(original);
      const variants: VariantRecord[] = [];

      for (const variant of processed.variants) {
        const key = publicKey(prefix, imageId, variantFileName(variant.step));
        await storage.put(key, variant.data, 'image/webp');
        keys.push(key);
        variants.push({ bytes: variant.data.length, h: variant.height, key, w: variant.width });
      }

      const ogKey = og && focal ? publicKey(prefix, imageId, ogFileName(...focal)) : null;

      if (og && ogKey) {
        await storage.put(ogKey, og, 'image/jpeg');
        keys.push(ogKey);
      }

      return {
        image: {
          createdAt: new Date(),
          createdById: actor?.id ?? null,
          createdByName: actor?.name ?? null,
          height: processed.height,
          id: imageId,
          ogKey,
          originalBytes: file.buffer.length,
          originalKey: original,
          originalMime: processed.mime,
          variants,
          width: processed.width,
        },
        keys,
      };
    } catch (error) {
      await this.deleteFiles(keys, 'failed write');
      throw error;
    }
  }

  /** 초점이 바뀐 사진의 공유용 JPEG를 원본으로 다시 만든다. 원본이 없으면 가장 큰 변환본으로 만든다. */
  private async rebuildOg(
    image: ChoidolsangPortfolioImage,
    focalX: number,
    focalY: number,
  ): Promise<string> {
    const storage = this.requireStorage();
    const key = publicKey(this.config.prefix, image.id, ogFileName(focalX, focalY));

    if (image.ogKey === key) {
      return key;
    }

    const largest = readVariants(image.variants).at(-1);
    const source =
      (await storage.getBuffer(image.originalKey)) ??
      (largest ? await storage.getBuffer(largest.key) : null);

    if (!source) {
      throw new NotFoundException('Original image not found');
    }

    const og = await this.queue.run(() => makeOgImage(source, focalX, focalY));
    await storage.put(key, og, 'image/jpeg');
    return key;
  }

  /** 커밋 뒤 파일 지우기. 실패해도 던지지 않고 로그만 남긴다(결정 4). */
  private async deleteFiles(keys: string[], reason: string): Promise<void> {
    if (keys.length === 0) {
      return;
    }

    if (!this.storage) {
      this.logger.warn(`media storage is off; ${keys.length} file(s) left (${reason})`);
      return;
    }

    try {
      await this.storage.delete(keys);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `failed to delete ${keys.length} media file(s) (${reason}): ${message}; first=${fileNameOf(keys[0])}`,
      );
    }
  }
}
