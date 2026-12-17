import sharp from 'sharp';
import {
  detectImageFormat,
  ImageRejectedError,
  ImageWorkQueue,
  inspectImage,
  makeOgImage,
  processImage,
  variantSteps,
} from './portfolio-image';
import {
  EXIF_MARKER,
  heicHeader,
  hugeHeaderPng,
  phoneJpeg,
  SVG,
  solid,
  twoTone,
} from './portfolio-image.helper-spec';

// 사람이 확정해야 함: 업로드 검사(형식·크기·픽셀 수)와 메타데이터 제거 (ADR-0031 결정 7).

async function rejection(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof ImageRejectedError) {
      return error.reason;
    }

    throw error;
  }

  throw new Error('expected a rejection');
}

async function pixel(buffer: Buffer, x: number, y: number): Promise<[number, number, number]> {
  const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  return [data[offset], data[offset + 1], data[offset + 2]];
}

describe('portfolio image checks (ADR-0031 결정 7)', () => {
  it('detects JPEG, PNG and WebP by the file content', async () => {
    expect(detectImageFormat(await phoneJpeg(400, 300))?.mime).toBe('image/jpeg');
    expect(detectImageFormat(await solid(400, 300, 'png'))?.mime).toBe('image/png');
    expect(detectImageFormat(await solid(400, 300, 'webp'))?.mime).toBe('image/webp');
  });

  it.each([
    ['HEIC', () => Promise.resolve(heicHeader())],
    ['SVG', () => Promise.resolve(SVG)],
    ['GIF', () => solid(400, 300, 'gif')],
    ['TIFF', () => solid(400, 300, 'tiff')],
    ['text', () => Promise.resolve(Buffer.from('hello world, not an image'))],
    ['empty', () => Promise.resolve(Buffer.alloc(0))],
    ['JPEG magic with garbage', () => Promise.resolve(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]))],
    [
      'RIFF that is not WebP',
      () => Promise.resolve(Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt ', 'latin1')),
    ],
  ])('rejects %s as unsupported', async (_name, make) => {
    expect(await rejection(inspectImage(await make()))).toBe('unsupported');
  });

  it('rejects a long side under 300px', async () => {
    expect(await rejection(inspectImage(await solid(299, 200, 'png')))).toBe('too-small');
    await expect(inspectImage(await solid(300, 10, 'png'))).resolves.toMatchObject({
      width: 300,
    });
  });

  it('rejects more than 100 million pixels before decoding', async () => {
    expect(await rejection(inspectImage(hugeHeaderPng(20_000, 20_000)))).toBe('too-large');
    expect(await rejection(processImage(hugeHeaderPng(10_001, 10_000)))).toBe('too-large');
  });

  it('reports the size after EXIF rotation', async () => {
    await expect(inspectImage(await phoneJpeg(800, 400, 6))).resolves.toMatchObject({
      height: 800,
      mime: 'image/jpeg',
      width: 400,
    });
  });
});

describe('portfolio image variants (ADR-0031 결정 7)', () => {
  it('makes only the steps not larger than the original', () => {
    expect(variantSteps(3000).map((step) => step.step)).toEqual([480, 960, 1440, 1920, 2560]);
    expect(variantSteps(2560).map((step) => step.step)).toEqual([480, 960, 1440, 1920, 2560]);
    expect(variantSteps(2000).map((step) => step.step)).toEqual([480, 960, 1440, 1920]);
    expect(variantSteps(400)).toEqual([{ step: 480, width: 400 }]);
  });

  it('rotates by EXIF, keeps the ratio and strips all metadata', async () => {
    // 1000×500 가로 사진을 방향 6(시계 90도)으로 저장 → 보이는 모습은 500×1000 세로
    const original = await phoneJpeg(1000, 500, 6);
    expect(original.includes(EXIF_MARKER)).toBe(true);

    const processed = await processImage(original);

    expect(processed).toMatchObject({ extension: 'jpg', height: 1000, width: 500 });
    expect(processed.variants.map(({ step, width, height }) => ({ height, step, width }))).toEqual([
      { height: 960, step: 480, width: 480 },
    ]);

    for (const variant of processed.variants) {
      const metadata = await sharp(variant.data).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.exif).toBeUndefined();
      expect(metadata.icc).toBeUndefined();
      expect(metadata.orientation).toBeUndefined();
      expect(variant.data.includes(EXIF_MARKER)).toBe(false);
      expect(variant.data.includes('GPS')).toBe(false);
    }

    // 방향 6은 원래 왼쪽(빨강)이 위로 간다.
    const [red, , blue] = await pixel(processed.variants[0].data, 240, 50);
    expect(red).toBeGreaterThan(200);
    expect(blue).toBeLessThan(60);
  });

  it('makes several steps for a large photo in ascending width', async () => {
    const processed = await processImage(await twoTone(2000, 1000).png().toBuffer());

    expect(processed.mime).toBe('image/png');
    expect(processed.variants.map((variant) => [variant.width, variant.height])).toEqual([
      [480, 240],
      [960, 480],
      [1440, 720],
      [1920, 960],
    ]);
  });

  it('makes a 1200×630 share JPEG cut at the focal point', async () => {
    // 2400×630 → 높이 630 맞춤, 남는 폭 1200. 초점 0 = 왼쪽(빨강), 100 = 오른쪽(파랑)
    const source = await twoTone(2400, 630).jpeg().toBuffer();
    const left = await makeOgImage(source, 0, 50);
    const right = await makeOgImage(source, 100, 50);

    expect(await sharp(left).metadata()).toMatchObject({
      format: 'jpeg',
      height: 630,
      width: 1200,
    });
    expect((await pixel(left, 600, 300))[0]).toBeGreaterThan(200);
    expect((await pixel(right, 600, 300))[2]).toBeGreaterThan(200);
    expect((await sharp(left).metadata()).exif).toBeUndefined();
  });

  it('enlarges a small photo to fill the share image', async () => {
    const og = await makeOgImage(await solid(600, 400, 'png'), 50, 50);
    expect(await sharp(og).metadata()).toMatchObject({ height: 630, width: 1200 });
  });
});

describe('image work queue', () => {
  it('runs one job at a time and keeps going after a failure', async () => {
    const queue = new ImageWorkQueue();
    const events: string[] = [];
    let running = 0;
    const job = (name: string, fail = false) =>
      queue.run(async () => {
        running += 1;
        expect(running).toBe(1);
        events.push(`start ${name}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        events.push(`end ${name}`);
        running -= 1;

        if (fail) {
          throw new Error(name);
        }

        return name;
      });

    const results = await Promise.allSettled([job('a'), job('b', true), job('c')]);

    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(events).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });
});
