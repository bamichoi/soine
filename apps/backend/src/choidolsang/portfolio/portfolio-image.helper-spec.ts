// biome-ignore-all lint/style/useNamingConvention: EXIF 태그 이름(IFD0, Copyright 등)은 sharp가 정한 그대로 쓴다.
import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';

// 포트폴리오 사진 시험용 그림. 시험 파일에서만 쓴다.

export const EXIF_MARKER = 'soine-exif-marker';

/** 왼쪽 절반 빨강·오른쪽 절반 파랑 사진 (회전·자르기를 색으로 확인한다) */
export function makeTwoTonePixels(width: number, height: number): Buffer {
  const pixels = Buffer.alloc(width * height * 3);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3;
      const isLeft = x < width / 2;
      pixels[offset] = isLeft ? 255 : 0;
      pixels[offset + 2] = isLeft ? 0 : 255;
    }
  }

  return pixels;
}

export function twoTone(width: number, height: number): sharp.Sharp {
  return sharp(makeTwoTonePixels(width, height), { raw: { channels: 3, height, width } });
}

/** EXIF 방향·표시 글자·GPS가 든 JPEG (휴대폰 사진처럼) */
export function phoneJpeg(width: number, height: number, orientation = 1): Promise<Buffer> {
  return twoTone(width, height)
    .jpeg({ quality: 80 })
    .withMetadata({ orientation })
    .withExifMerge({
      IFD0: { Copyright: EXIF_MARKER },
      IFD3: { GPSLatitude: '37/1 33/1 0/1', GPSLatitudeRef: 'N' },
    })
    .toBuffer();
}

export function solid(width: number, height: number, format: 'png' | 'webp' | 'gif' | 'tiff') {
  return sharp({ create: { background: '#888888', channels: 3, height, width } })
    .toFormat(format)
    .toBuffer();
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** 머리에 큰 크기만 적은 작은 PNG (픽셀 폭탄 흉내) */
export function hugeHeaderPng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.alloc(16))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** HEIC 파일 머리 (ftyp heic) */
export function heicHeader(): Buffer {
  const box = Buffer.alloc(32);
  box.writeUInt32BE(24, 0);
  box.write('ftypheic', 4, 'latin1');
  box.write('mif1heic', 16, 'latin1');
  return box;
}

export const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600"/></svg>',
);
