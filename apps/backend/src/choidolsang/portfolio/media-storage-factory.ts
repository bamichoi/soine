import type { MediaConfig } from './media-config';
import { LocalMediaStorage, type MediaStorage } from './media-storage';
import { S3MediaStorage } from './media-storage-s3';

/** 설정으로 드라이버를 고른다. s3인데 버킷이 없으면 null(저장소 꺼짐, 503). */
export function createMediaStorage(config: MediaConfig): MediaStorage | null {
  if (config.driver === 'local') {
    return new LocalMediaStorage(config.localDir);
  }

  return config.s3Bucket ? S3MediaStorage.create(config.s3Bucket, config.s3Region) : null;
}
