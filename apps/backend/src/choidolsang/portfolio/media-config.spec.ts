// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(MEDIA_*, PORT)을 그대로 쓴다.
import { resolve } from 'node:path';
import { readMediaConfig } from './media-config';

describe('media config (ADR-0031 결정 11)', () => {
  it('defaults to the local driver', () => {
    expect(readMediaConfig({ PORT: '4101' })).toEqual({
      driver: 'local',
      localDir: resolve('.media'),
      prefix: 'choidolsang/portfolio/',
      publicBaseUrl: 'http://127.0.0.1:4101/choidolsang/public/media',
      s3Bucket: null,
      s3Region: 'ap-northeast-2',
    });
  });

  it('reads the s3 settings and trims the public base url', () => {
    expect(
      readMediaConfig({
        MEDIA_PUBLIC_BASE_URL: 'https://api.example.com/choidolsang/public/media/',
        MEDIA_S3_BUCKET: 'example-media-bucket',
        MEDIA_S3_PREFIX: 'choidolsang/portfolio/',
        MEDIA_S3_REGION: 'ap-northeast-2',
        MEDIA_STORAGE_DRIVER: 's3',
      }),
    ).toMatchObject({
      driver: 's3',
      publicBaseUrl: 'https://api.example.com/choidolsang/public/media',
      s3Bucket: 'example-media-bucket',
    });
  });

  it('turns storage off (null bucket) when s3 has no bucket', () => {
    expect(readMediaConfig({ MEDIA_STORAGE_DRIVER: 's3' }).s3Bucket).toBeNull();
  });

  it.each([
    [{ MEDIA_STORAGE_DRIVER: 'disk' }, /MEDIA_STORAGE_DRIVER/],
    [{ MEDIA_S3_PREFIX: '../x/' }, /MEDIA_S3_PREFIX/],
    [{ MEDIA_S3_PREFIX: 'choidolsang/portfolio' }, /MEDIA_S3_PREFIX/],
    [{ MEDIA_S3_PREFIX: '/abs/' }, /MEDIA_S3_PREFIX/],
    [{ MEDIA_PUBLIC_BASE_URL: 'ftp://x' }, /MEDIA_PUBLIC_BASE_URL/],
    [{ MEDIA_PUBLIC_BASE_URL: 'not a url' }, /MEDIA_PUBLIC_BASE_URL/],
    [{ MEDIA_PUBLIC_BASE_URL: 'https://x/media?a=1' }, /MEDIA_PUBLIC_BASE_URL/],
    [{ MEDIA_S3_BUCKET: 'Bad_Bucket', MEDIA_STORAGE_DRIVER: 's3' }, /MEDIA_S3_BUCKET/],
    [{ MEDIA_S3_REGION: 'seoul' }, /MEDIA_S3_REGION/],
  ])('refuses %j', (env, message) => {
    expect(() => readMediaConfig(env)).toThrow(message);
  });
});
