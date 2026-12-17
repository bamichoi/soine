// 포트폴리오 사진 실제 DB 통합 시험 (ADR-0031). 가짜 Prisma로는 확인되지 않는 것을 본다:
// 올리기→변환→저장(로컬 드라이버)→공개 파일 열기→순서 바꾸기→바꾸기→삭제가 표·파일에 맞게 남고 지워지는지,
// 자리 잠금으로 장수가 넘치지 않는지, 공유 미리보기 파일이 초점을 따라 새 키로 바뀌는지, 목록에 없는 자리 처리.
// 사람이 확정해야 함: 삭제·바꾸기 때 파일을 바로 지우는 규칙(결정 4).
//
// CHOIDOLSANG_INTEGRATION_DATABASE_URL(없으면 CI가 넣는 DANDELION_INTEGRATION_DATABASE_URL)이 있을 때만 돈다.
// 마이그레이션을 적용한 버리는 DB를 가리켜야 한다(고정 자리 home-feature·site-og에 사진을 올렸다가 지운다).
// 파일은 임시 폴더에 쓰고, 시험이 만든 행은 끝나면 지운다.
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../prisma/prisma.service';
import type { MediaConfig } from './media-config';
import { LocalMediaStorage } from './media-storage';
import { ChoidolsangPortfolioService } from './portfolio.service';
import type { PortfolioCatalog } from './portfolio-catalog';
import { EXIF_MARKER, phoneJpeg, solid } from './portfolio-image.helper-spec';
import { readVariants } from './portfolio-views';

const DATABASE_URL =
  process.env.CHOIDOLSANG_INTEGRATION_DATABASE_URL ??
  process.env.DANDELION_INTEGRATION_DATABASE_URL;
const describeWithDatabase = DATABASE_URL ? describe : describe.skip;

const ACTOR = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: '시험 관리자' };
const BASE_URL = 'https://api.example.com/choidolsang/public/media';

describeWithDatabase('choidolsang portfolio with a real database (ADR-0031)', () => {
  const tag = randomUUID().slice(0, 8);
  const conceptId = `itest-${tag}`;
  const recordId = `itest-${tag}-rec`;
  const photosKey = `concept-${conceptId}-photos`;
  const coverKey = `concept-${conceptId}-cover`;
  const goneKey = `concept-gone-${tag}-cover`;
  const catalog: PortfolioCatalog = {
    archiveRecords: [{ conceptId, desc: null, id: recordId, title: `시험 기록 ${tag}` }],
    concepts: [{ components: ['떡'], id: conceptId, name: `시험 ${tag}` }],
  };
  let prisma: PrismaService;
  let service: ChoidolsangPortfolioService;
  let storage: LocalMediaStorage;
  let root: string;
  let previousDatabaseUrl: string | undefined;
  const madePhotoIds = new Set<string>();

  const file = async (width = 1000, height = 600) => ({ buffer: await phoneJpeg(width, height) });

  async function filesUnder(imageId: string): Promise<string[]> {
    try {
      return (await readdir(join(root, 'choidolsang/portfolio/public', imageId))).sort();
    } catch {
      return [];
    }
  }

  async function originalExists(key: string): Promise<boolean> {
    return (await storage.getStream(key)) !== null;
  }

  async function add(key: string, width?: number, height?: number) {
    const photo = await service.addPhoto(key, await file(width, height), ACTOR);
    madePhotoIds.add(photo.id);
    return photo;
  }

  beforeAll(async () => {
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;
    prisma = new PrismaService();
    root = await mkdtemp(join(tmpdir(), 'soine-portfolio-it-'));
    storage = new LocalMediaStorage(root);
    const config: MediaConfig = {
      driver: 'local',
      localDir: root,
      prefix: 'choidolsang/portfolio/',
      publicBaseUrl: BASE_URL,
      s3Bucket: null,
      s3Region: 'ap-northeast-2',
    };
    service = new ChoidolsangPortfolioService(prisma, catalog, config, storage);
  });

  afterAll(async () => {
    if (prisma) {
      const photos = await prisma.choidolsangPortfolioPhoto.findMany({
        select: { id: true, imageId: true, mobileImageId: true },
        where: {
          // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
          OR: [{ slotKey: { contains: tag } }, { id: { in: [...madePhotoIds] } }],
        },
      });
      const imageIds = photos.flatMap((photo) =>
        photo.mobileImageId ? [photo.imageId, photo.mobileImageId] : [photo.imageId],
      );
      await prisma.choidolsangPortfolioPhoto.deleteMany({
        where: { id: { in: photos.map((photo) => photo.id) } },
      });
      await prisma.choidolsangPortfolioImage.deleteMany({ where: { id: { in: imageIds } } });
      await prisma.$disconnect();
    }

    process.env.DATABASE_URL = previousDatabaseUrl;
    await rm(root, { force: true, recursive: true });
  });

  it('uploads, converts, serves, reorders, replaces and deletes group photos', async () => {
    const first = await add(photosKey, 3000, 2000);
    const second = await add(photosKey, 1000, 1400);
    const third = await add(photosKey);

    expect([first.position, second.position, third.position]).toEqual([1, 2, 3]);
    expect(first).toMatchObject({
      createdByName: '시험 관리자',
      image: { height: 2000, width: 3000 },
      recommended: '2400×1600',
      warnings: [],
    });
    // 둘째 장부터는 세로 4:5 규칙(최소 800×1000): 1000×1400 세로 → 경고 없음,
    // 셋째 1000×600 가로 → 짧은 변이 작고 방향도 다르다.
    expect(second.warnings).toEqual([]);
    expect(third.warnings).toEqual(['small', 'landscape']);
    expect(first.image.srcSet.map((item) => item.w)).toEqual([480, 960, 1440, 1920, 2560]);
    expect(first.image.src).toBe(`${BASE_URL}/${first.image.id}/2560.webp`);

    // 원본은 비공개 폴더에 EXIF째로 남고, 공개 폴더에는 변환본만 있다.
    const row = await prisma.choidolsangPortfolioImage.findUniqueOrThrow({
      where: { id: first.image.id },
    });
    expect(row.originalKey).toBe(`choidolsang/portfolio/originals/${first.image.id}.jpg`);
    expect((await storage.getBuffer(row.originalKey))?.includes(EXIF_MARKER)).toBe(true);
    expect(await filesUnder(first.image.id)).toEqual([
      '1440.webp',
      '1920.webp',
      '2560.webp',
      '480.webp',
      '960.webp',
    ]);

    // 공개 파일 열기
    const media = await service.openPublicMedia(first.image.id, '960.webp');
    const chunks: Buffer[] = [];
    for await (const chunk of media.stream) {
      chunks.push(chunk as Buffer);
    }
    const served = Buffer.concat(chunks);
    expect(media.contentType).toBe('image/webp');
    expect(served.includes(EXIF_MARKER)).toBe(false);
    expect(await sharp(served).metadata()).toMatchObject({ format: 'webp', width: 960 });

    // 순서 바꾸기: 3 → 1 → 2
    const reordered = await service.reorder(photosKey, [third.id, first.id, second.id]);
    expect(reordered.photos.map((photo) => [photo.id, photo.position])).toEqual([
      [third.id, 1],
      [first.id, 2],
      [second.id, 3],
    ]);
    await expect(service.reorder(photosKey, [third.id, first.id])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.reorder(photosKey, [third.id, first.id, first.id])).rejects.toBeInstanceOf(
      BadRequestException,
    );

    // 설명·초점
    const edited = await service.updatePhoto(first.id, { alt: '  정면 사진 ', focalX: 30 }, ACTOR);
    expect(edited).toMatchObject({ alt: '정면 사진', focalX: 30, focalY: 50 });
    expect((await service.updatePhoto(first.id, { alt: '' }, ACTOR)).alt).toBeNull();
    await service.updatePhoto(first.id, { alt: '정면 사진' }, ACTOR);

    // 바꾸기: 설명·초점·순서는 그대로, 옛 파일은 지워진다.
    const oldImageId = first.image.id;
    const replaced = await service.replaceImage(first.id, await file(1200, 800), ACTOR);
    expect(replaced).toMatchObject({ alt: '정면 사진', focalX: 30, id: first.id, position: 2 });
    expect(replaced.image.id).not.toBe(oldImageId);
    expect(await filesUnder(oldImageId)).toEqual([]);
    expect(await originalExists(row.originalKey)).toBe(false);
    expect(
      await prisma.choidolsangPortfolioImage.findUnique({ where: { id: oldImageId } }),
    ).toBeNull();
    await expect(service.openPublicMedia(oldImageId, '480.webp')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    // 삭제: 행·파일이 지워지고 남은 순서가 1부터 다시 매겨진다.
    const deletedImageId = replaced.image.id;
    await service.deletePhoto(first.id);
    madePhotoIds.delete(first.id);
    const after = await service.getSlot(photosKey);
    expect(after.photos.map((photo) => [photo.id, photo.position])).toEqual([
      [third.id, 1],
      [second.id, 2],
    ]);
    expect(await filesUnder(deletedImageId)).toEqual([]);
    await expect(service.openPublicMedia(deletedImageId, '480.webp')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.deletePhoto(first.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps a single slot to one photo', async () => {
    const cover = await add(coverKey, 800, 1200);
    expect(cover.position).toBe(1);
    await expect(add(coverKey)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.reorder(coverKey, [cover.id])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lets only one of several parallel uploads take the last place', async () => {
    const key = `archive-${recordId}-photos`;
    // 39장은 파일 없이 행만 만든다(장수 확인용).
    for (let position = 1; position <= 39; position += 1) {
      const image = await prisma.choidolsangPortfolioImage.create({
        data: {
          height: 600,
          originalBytes: 1,
          originalKey: `choidolsang/portfolio/originals/${randomUUID()}.jpg`,
          originalMime: 'image/jpeg',
          variants: [],
          width: 400,
        },
      });
      await prisma.choidolsangPortfolioPhoto.create({
        data: { imageId: image.id, position, slotKey: key },
      });
    }

    const buffers = await Promise.all([file(), file(), file()]);
    const results = await Promise.allSettled(
      buffers.map((upload) => service.addPhoto(key, upload, ACTOR)),
    );
    const fulfilled = results.filter((result) => result.status === 'fulfilled');

    expect(fulfilled).toHaveLength(1);
    expect(
      results
        .filter((result) => result.status === 'rejected')
        .every((result) => (result as PromiseRejectedResult).reason instanceof ConflictException),
    ).toBe(true);
    expect(await prisma.choidolsangPortfolioPhoto.count({ where: { slotKey: key } })).toBe(40);
    // 진 업로드가 쓴 파일은 지워졌다(이긴 사진 하나의 파일만 남는다).
    const winner = (fulfilled[0] as PromiseFulfilledResult<{ image: { id: string } }>).value;
    const folders = await readdir(join(root, 'choidolsang/portfolio/public'));
    const originals = await readdir(join(root, 'choidolsang/portfolio/originals'));
    expect(folders).toContain(winner.image.id);
    expect(originals.filter((name) => name.startsWith(winner.image.id))).toHaveLength(1);
    const orphanFolders = [];
    for (const folder of folders) {
      if (!(await prisma.choidolsangPortfolioImage.findUnique({ where: { id: folder } }))) {
        orphanFolders.push(folder);
      }
    }
    expect(orphanFolders).toEqual([]);
  });

  it('makes the share JPEG with the focal point and swaps it when the focal point moves', async () => {
    const existing = await prisma.choidolsangPortfolioPhoto.count({
      where: { slotKey: 'site-og' },
    });

    if (existing > 0) {
      // 버리는 DB가 아니면 고정 자리를 건드리지 않는다.
      return;
    }

    const photo = await add('site-og', 2400, 1260);
    expect(await filesUnder(photo.image.id)).toContain('og-50-50.jpg');
    await expect(service.updatePhoto(photo.id, { alt: '설명' }, ACTOR)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    await service.updatePhoto(photo.id, { focalX: 20, focalY: 80 }, ACTOR);
    const files = await filesUnder(photo.image.id);
    expect(files).toContain('og-20-80.jpg');
    expect(files).not.toContain('og-50-50.jpg');

    const og = await service.openPublicMedia(photo.image.id, 'og-20-80.jpg');
    expect(og.contentType).toBe('image/jpeg');
    og.stream.destroy();
    await expect(service.openPublicMedia(photo.image.id, 'og-50-50.jpg')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    const publicView = await service.getPublicPortfolio();
    expect(publicView.slots['site-og']).toEqual([
      expect.objectContaining({
        alt: null,
        og: `${BASE_URL}/${photo.image.id}/og-20-80.jpg`,
      }),
    ]);

    await service.deletePhoto(photo.id);
    madePhotoIds.delete(photo.id);
    expect(await filesUnder(photo.image.id)).toEqual([]);
  });

  it('adds, replaces and deletes the mobile image of a home photo', async () => {
    const existing = await prisma.choidolsangPortfolioPhoto.count({
      where: { slotKey: 'home-feature' },
    });

    if (existing > 0) {
      return;
    }

    const photo = await add('home-feature', 2560, 1440);
    expect(await filesUnder(photo.image.id)).toContain('og-50-50.jpg');

    const withMobile = await service.putMobileImage(photo.id, await file(1080, 1920), ACTOR);
    const firstMobileId = withMobile.mobileImage!.id;
    expect(withMobile).toMatchObject({ mobileRecommended: '1080×1920', mobileWarnings: [] });

    const swapped = await service.putMobileImage(photo.id, await file(1920, 1080), ACTOR);
    expect(swapped.mobileWarnings).toEqual(['landscape']);
    expect(await filesUnder(firstMobileId)).toEqual([]);

    const publicView = await service.getPublicPortfolio();
    expect(publicView.slots['home-feature']?.[0].mobile).toMatchObject({
      height: 1080,
      width: 1920,
    });

    const secondMobileId = swapped.mobileImage!.id;
    const cleared = await service.deleteMobileImage(photo.id, ACTOR);
    expect(cleared.mobileImage).toBeNull();
    expect(await filesUnder(secondMobileId)).toEqual([]);
    await expect(service.deleteMobileImage(photo.id, ACTOR)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    await expect(
      service.putMobileImage(
        (await add(coverKey.replace('cover', 'photos'))).id,
        await file(),
        ACTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await service.deletePhoto(photo.id);
    madePhotoIds.delete(photo.id);
  });

  it('shows photos of slots that left the catalog only to admins, and lets them be deleted', async () => {
    const image = await prisma.choidolsangPortfolioImage.create({
      data: {
        height: 600,
        originalBytes: 1,
        originalKey: `choidolsang/portfolio/originals/${randomUUID()}.jpg`,
        originalMime: 'image/jpeg',
        variants: [],
        width: 400,
      },
    });
    const photo = await prisma.choidolsangPortfolioPhoto.create({
      data: { imageId: image.id, position: 1, slotKey: goneKey },
    });

    const list = await service.listSlots();
    expect(list.unlistedSlots).toContainEqual(
      expect.objectContaining({
        count: 1,
        key: goneKey,
        kind: 'single',
        name: { id: `gone-${tag}`, label: '컨셉', part: '표지' },
      }),
    );
    const detail = await service.getSlot(goneKey);
    expect(detail).toMatchObject({ guide: null, listed: false, name: `컨셉 gone-${tag} · 표지` });
    expect(detail.photos[0].warnings).toEqual([]);
    expect(Object.keys((await service.getPublicPortfolio()).slots)).not.toContain(goneKey);
    await expect(service.addPhoto(goneKey, await file(), ACTOR)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.updatePhoto(photo.id, { focalX: 10 }, ACTOR)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    await service.deletePhoto(photo.id);
    await expect(service.getSlot(goneKey)).rejects.toBeInstanceOf(NotFoundException);
    expect(
      await prisma.choidolsangPortfolioImage.findUnique({ where: { id: image.id } }),
    ).toBeNull();
  });

  it('rejects files by their content before writing anything', async () => {
    const before = await readdir(root, { recursive: true });
    await expect(
      service.addPhoto(
        coverKey.replace('cover', 'photos'),
        { buffer: await solid(400, 300, 'gif') },
        ACTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await readdir(root, { recursive: true })).toEqual(before);
    expect(readVariants('nope')).toEqual([]);
  });
});
