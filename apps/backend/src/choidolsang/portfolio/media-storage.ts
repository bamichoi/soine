import { mkdir, open, rename, rm, rmdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';

// 포트폴리오 사진 저장소 (ADR-0031 결정 5). 드라이버 둘(local·s3)이 같은 인터페이스를 따른다.
// 키는 서비스가 정해진 모양으로만 만든다(media-keys.ts). 드라이버도 키 모양을 다시 확인해 경로 조작을 막는다.

export type StoredObject = {
  stream: Readable;
  /** 바이트 수. 모르면 null */
  contentLength: number | null;
};

export interface MediaStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** 없으면 null */
  getStream(key: string): Promise<StoredObject | null>;
  /** 없으면 null */
  getBuffer(key: string): Promise<Buffer | null>;
  /** 없는 키는 건너뛴다 */
  delete(keys: string[]): Promise<void>;
}

/** 저장소 키 모양: 소문자·숫자·하이픈·점으로 된 칸을 /로 잇는다. 빈 칸·`.`·`..` 칸은 없다. */
const KEY_SEGMENT_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

export function isSafeStorageKey(key: string): boolean {
  if (key.length === 0 || key.length > 300) {
    return false;
  }

  return key
    .split('/')
    .every(
      (segment) => KEY_SEGMENT_PATTERN.test(segment) && segment !== '.' && !segment.includes('..'),
    );
}

export function assertSafeKey(key: string): void {
  if (!isSafeStorageKey(key)) {
    throw new Error('Unsafe media storage key');
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

/** 디스크 폴더 드라이버 (로컬 개발·테스트). 폴더 밖으로 나가는 경로는 만들지 않는다. */
export class LocalMediaStorage implements MediaStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  /** 키 → 폴더 안 절대 경로. 폴더 밖이면 던진다. */
  pathOf(key: string): string {
    assertSafeKey(key);
    const path = resolve(this.root, ...key.split('/'));

    if (!path.startsWith(`${this.root}${sep}`)) {
      throw new Error('Unsafe media storage key');
    }

    return path;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    // 반쯤 쓴 파일이 보이지 않게 임시 파일에 쓰고 옮긴다.
    const temporary = `${path}.${process.pid}.${Date.now()}.tmp`;

    try {
      await writeFile(temporary, body);
      await rename(temporary, path);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async getStream(key: string): Promise<StoredObject | null> {
    const path = this.pathOf(key);

    try {
      // 파일을 먼저 연 뒤 스트림을 만든다. 돌려준 뒤 파일이 지워져도 열린 파일은 끝까지 읽힌다.
      const handle = await open(path, 'r');

      try {
        const info = await handle.stat();

        if (!info.isFile()) {
          await handle.close();
          return null;
        }

        return { contentLength: info.size, stream: handle.createReadStream() };
      } catch (error) {
        await handle.close();
        throw error;
      }
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }

      throw error;
    }
  }

  async getBuffer(key: string): Promise<Buffer | null> {
    const object = await this.getStream(key);

    if (!object) {
      return null;
    }

    const chunks: Buffer[] = [];

    for await (const chunk of object.stream) {
      chunks.push(chunk as Buffer);
    }

    return Buffer.concat(chunks);
  }

  async delete(keys: string[]): Promise<void> {
    const folders = new Set<string>();

    for (const key of keys) {
      const path = this.pathOf(key);

      try {
        await unlink(path);
      } catch (error) {
        if (!isNotFound(error)) {
          throw error;
        }
      }

      folders.add(dirname(path));
    }

    // 비게 된 사진 폴더({imageId}/)는 지운다. 저장 폴더 자체와 그 밖은 건드리지 않는다.
    for (const folder of folders) {
      if (folder.startsWith(`${this.root}${sep}`)) {
        await rmdir(folder).catch(() => undefined);
      }
    }
  }
}
