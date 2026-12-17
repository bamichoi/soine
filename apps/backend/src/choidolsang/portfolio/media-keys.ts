// 포트폴리오 사진 파일 키 (ADR-0031 결정 5). 키는 이 파일의 함수로만 만든다.
//   원본:   {prefix}originals/{imageId}.{jpg|png|webp}   — 공개하지 않는다
//   변환본: {prefix}public/{imageId}/{폭 단계}.webp
//   공유용: {prefix}public/{imageId}/og-{초점X}-{초점Y}.jpg
// 공유용 파일 이름에 초점을 넣어, 초점을 바꾸면 새 키가 되게 한다(결정 7 '새 키'). 같은 키의 내용은 바뀌지 않는다.

/** 변환 폭 단계 (결정 7). 원본보다 큰 단계는 만들지 않는다. */
export const VARIANT_WIDTHS = [480, 960, 1440, 1920, 2560] as const;
export type VariantWidth = (typeof VARIANT_WIDTHS)[number];

export type OriginalExtension = 'jpg' | 'png' | 'webp';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function assertImageId(imageId: string): void {
  if (!UUID_PATTERN.test(imageId)) {
    throw new Error('Image id must be a lowercase uuid');
  }
}

function assertFocal(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    throw new Error('Focal point must be an integer from 0 to 100');
  }
}

export function originalKey(prefix: string, imageId: string, extension: OriginalExtension): string {
  assertImageId(imageId);
  return `${prefix}originals/${imageId}.${extension}`;
}

/** 공개 파일 이름 → 키. 공개 경로는 이 함수로만 키를 만들므로 public/ 밖을 읽을 수 없다. */
export function publicKey(prefix: string, imageId: string, file: string): string {
  assertImageId(imageId);

  if (parsePublicFileName(file) === null) {
    throw new Error('Invalid public media file name');
  }

  return `${prefix}public/${imageId}/${file}`;
}

export function variantFileName(width: VariantWidth): string {
  return `${width}.webp`;
}

export function ogFileName(focalX: number, focalY: number): string {
  assertFocal(focalX);
  assertFocal(focalY);
  return `og-${focalX}-${focalY}.jpg`;
}

export type PublicFile =
  | { kind: 'variant'; width: VariantWidth; contentType: 'image/webp' }
  | { kind: 'og'; contentType: 'image/jpeg' };

const VARIANT_FILE_PATTERN = /^(480|960|1440|1920|2560)\.webp$/;
// 0~100, 앞자리 0 없음
const OG_FILE_PATTERN = /^og-(100|[1-9]?\d)-(100|[1-9]?\d)\.jpg$/;

/** 공개 경로 파일 이름 확인. 정해진 이름이 아니면 null */
export function parsePublicFileName(file: string): PublicFile | null {
  const variant = VARIANT_FILE_PATTERN.exec(file);

  if (variant) {
    return {
      contentType: 'image/webp',
      kind: 'variant',
      width: Number(variant[1]) as VariantWidth,
    };
  }

  return OG_FILE_PATTERN.test(file) ? { contentType: 'image/jpeg', kind: 'og' } : null;
}

/** 키의 마지막 칸 (파일 이름) */
export function fileNameOf(key: string): string {
  return key.slice(key.lastIndexOf('/') + 1);
}
