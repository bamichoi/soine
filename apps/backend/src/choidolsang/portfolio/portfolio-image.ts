import sharp from 'sharp';
import { type OriginalExtension, VARIANT_WIDTHS, type VariantWidth } from './media-keys';

// 포트폴리오 사진 검사·변환 (ADR-0031 결정 7). 사람이 확정해야 함: 외부 파일을 서버에서 여는 일이다.
// - 형식은 확장자·Content-Type이 아니라 파일 내용(앞 바이트 + sharp 메타데이터)으로 판정한다. JPEG·PNG·WebP만 받는다.
//   앞 바이트를 먼저 보므로 HEIC·SVG·GIF·TIFF·AVIF 등은 sharp가 열기 전에 거절된다.
// - 픽셀 상한 1억(limitInputPixels), 긴 변 300px 미만 거절. 크기 한도(30MB)는 업로드 단계(multer)에서 막는다.
// - EXIF 방향대로 돌리고(rotate), 메타데이터는 남기지 않는다(withMetadata를 쓰지 않음). 색 공간은 sRGB.
// - WebP 품질 80·effort 4, 폭 단계 480·960·1440·1920·2560 중 원본 폭 이하만. 원본이 480보다 좁으면 원본 폭 하나(이름은 480).
// - 공유 미리보기는 1200×630 JPEG 품질 85, 초점 기준으로 잘라 낸다(CSS object-position과 같은 계산).

export const MAX_INPUT_PIXELS = 100_000_000;
export const MIN_LONG_SIDE = 300;
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

// 메모리 2GB 서버를 지키려고 libvips 작업 스레드를 하나로, 연산 캐시를 끈다. 서비스는 사진을 한 장씩만 변환한다.
sharp.concurrency(1);
sharp.cache(false);

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export type ImageRejection = 'unsupported' | 'too-small' | 'too-large';

export class ImageRejectedError extends Error {
  constructor(readonly reason: ImageRejection) {
    super(`Image rejected: ${reason}`);
    this.name = 'ImageRejectedError';
  }
}

type DetectedFormat = { mime: ImageMime; extension: OriginalExtension; sharpFormat: string };

const FORMATS: Record<OriginalExtension, DetectedFormat> = {
  jpg: { extension: 'jpg', mime: 'image/jpeg', sharpFormat: 'jpeg' },
  png: { extension: 'png', mime: 'image/png', sharpFormat: 'png' },
  webp: { extension: 'webp', mime: 'image/webp', sharpFormat: 'webp' },
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** 파일 앞 바이트로 형식을 본다. JPEG·PNG·WebP가 아니면 null */
export function detectImageFormat(buffer: Buffer): DetectedFormat | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return FORMATS.jpg;
  }

  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return FORMATS.png;
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return FORMATS.webp;
  }

  return null;
}

const SHARP_INPUT_OPTIONS: sharp.SharpOptions = {
  // 손상이 아주 심한 파일만 거절한다(휴대폰 JPEG의 사소한 경고는 받는다).
  failOn: 'error',
  limitInputPixels: MAX_INPUT_PIXELS,
};

export type ImageVariant = {
  /** 파일 이름에 쓰는 폭 단계 */
  step: VariantWidth;
  width: number;
  height: number;
  data: Buffer;
};

export type ProcessedImage = {
  mime: ImageMime;
  extension: OriginalExtension;
  /** 회전을 반영한 원본 크기 */
  width: number;
  height: number;
  variants: ImageVariant[];
};

/** 원본 폭으로 만들 단계. 원본이 480보다 좁으면 원본 폭 하나 */
export function variantSteps(width: number): { step: VariantWidth; width: number }[] {
  const steps = VARIANT_WIDTHS.filter((step) => step <= width).map((step) => ({
    step,
    width: step,
  }));

  return steps.length > 0 ? steps : [{ step: VARIANT_WIDTHS[0], width }];
}

/** EXIF 방향 5~8은 가로·세로가 바뀐다 */
function orientedSize(metadata: sharp.Metadata): { width: number; height: number } {
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  const swaps = (metadata.orientation ?? 1) >= 5;

  return swaps ? { height: width, width: height } : { height, width };
}

/** 형식·크기를 확인하고 회전 반영 크기를 돌려준다. 받을 수 없으면 ImageRejectedError */
export async function inspectImage(
  buffer: Buffer,
): Promise<DetectedFormat & { width: number; height: number }> {
  const format = detectImageFormat(buffer);

  if (!format) {
    throw new ImageRejectedError('unsupported');
  }

  let metadata: sharp.Metadata;

  try {
    metadata = await sharp(buffer, SHARP_INPUT_OPTIONS).metadata();
  } catch (error) {
    // 머리에 적힌 픽셀 수가 상한을 넘으면 sharp가 풀기 전에 막는다.
    const isPixelLimit = error instanceof Error && /pixel limit/i.test(error.message);
    throw new ImageRejectedError(isPixelLimit ? 'too-large' : 'unsupported');
  }

  if (metadata.format !== format.sharpFormat || !metadata.width || !metadata.height) {
    throw new ImageRejectedError('unsupported');
  }

  if (metadata.width * metadata.height > MAX_INPUT_PIXELS) {
    throw new ImageRejectedError('too-large');
  }

  const size = orientedSize(metadata);

  if (Math.max(size.width, size.height) < MIN_LONG_SIDE) {
    throw new ImageRejectedError('too-small');
  }

  return { ...format, ...size };
}

async function makeVariant(buffer: Buffer, step: VariantWidth, width: number) {
  const { data, info } = await sharp(buffer, SHARP_INPUT_OPTIONS)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .toColorspace('srgb')
    .webp({ effort: 4, quality: 80 })
    .toBuffer({ resolveWithObject: true });

  return { data, height: info.height, step, width: info.width };
}

/** 검사 후 변환본을 만든다. 메타데이터는 남기지 않는다. */
export async function processImage(buffer: Buffer): Promise<ProcessedImage> {
  const inspected = await inspectImage(buffer);
  const variants: ImageVariant[] = [];

  try {
    for (const { step, width } of variantSteps(inspected.width)) {
      variants.push(await makeVariant(buffer, step, width));
    }
  } catch {
    throw new ImageRejectedError('unsupported');
  }

  return {
    extension: inspected.extension,
    height: inspected.height,
    mime: inspected.mime,
    variants,
    width: inspected.width,
  };
}

/**
 * 공유 미리보기 JPEG. 1200×630을 덮도록 줄이고(필요하면 키우고), 초점 기준으로 잘라 낸다.
 * 자르는 위치는 CSS object-position(초점%)과 같다: 남는 폭 × 초점%.
 */
export async function makeOgImage(buffer: Buffer, focalX: number, focalY: number): Promise<Buffer> {
  const inspected = await inspectImage(buffer);
  const scale = Math.max(OG_WIDTH / inspected.width, OG_HEIGHT / inspected.height);
  const width = Math.max(OG_WIDTH, Math.round(inspected.width * scale));
  const height = Math.max(OG_HEIGHT, Math.round(inspected.height * scale));
  const left = Math.round(((width - OG_WIDTH) * focalX) / 100);
  const top = Math.round(((height - OG_HEIGHT) * focalY) / 100);

  return sharp(buffer, SHARP_INPUT_OPTIONS)
    .rotate()
    .resize({ fit: 'fill', height, width })
    .extract({ height: OG_HEIGHT, left, top, width: OG_WIDTH })
    .toColorspace('srgb')
    .jpeg({ mozjpeg: true, quality: 85 })
    .toBuffer();
}

/** 사진 변환을 한 번에 하나씩 돌린다(결정 7 '동시에 한 장만'). */
export class ImageWorkQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work, work);
    // 실패해도 다음 작업은 이어서 돈다.
    this.tail = result.catch(() => undefined);
    return result;
  }
}
