// biome-ignore-all lint/style/useNamingConvention: AWS SDK 명령 입력·출력 이름(Bucket, Key 등)은 SDK가 정한 그대로 쓴다.
import type { Readable } from 'node:stream';
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { assertSafeKey, type MediaStorage, type StoredObject } from './media-storage';

// S3 드라이버 (ADR-0031 결정 5). 버킷은 비공개, 이전 버전 30일 보관(버전 관리).
// 지우기는 DeleteObjects(삭제 표시)라 s3:DeleteObjectVersion 권한이 필요 없다.

/** S3 드라이버. 자격 증명은 기본 체인(운영은 EC2 인스턴스 역할)이다. 접근 키를 받지 않는다. */
export class S3MediaStorage implements MediaStorage {
  constructor(
    private readonly bucket: string,
    private readonly client: S3Client,
  ) {}

  static create(bucket: string, region: string): S3MediaStorage {
    return new S3MediaStorage(bucket, new S3Client({ region }));
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(
      new PutObjectCommand({
        Body: body,
        Bucket: this.bucket,
        ContentLength: body.length,
        ContentType: contentType,
        Key: key,
      }),
    );
  }

  async getStream(key: string): Promise<StoredObject | null> {
    assertSafeKey(key);

    try {
      const output = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );

      if (!output.Body) {
        return null;
      }

      return {
        contentLength: typeof output.ContentLength === 'number' ? output.ContentLength : null,
        stream: output.Body as Readable,
      };
    } catch (error) {
      if (error instanceof NoSuchKey) {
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
    for (const key of keys) {
      assertSafeKey(key);
    }

    // DeleteObjects는 한 번에 1000개까지 받는다. 한 사진은 많아야 8개 남짓이다.
    for (let start = 0; start < keys.length; start += 1000) {
      const chunk = keys.slice(start, start + 1000);
      const output = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: chunk.map((key) => ({ Key: key })), Quiet: true },
        }),
      );

      if (output.Errors && output.Errors.length > 0) {
        throw new Error(`Failed to delete ${output.Errors.length} media object(s)`);
      }
    }
  }
}
