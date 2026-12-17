import { resolve } from 'node:path';

// 포트폴리오 사진 저장소 설정 (ADR-0031 결정 5·11).
// 버킷 이름은 환경변수로만 받는다(저장소가 공개라 파일에 적지 않는다). AWS 접근 키는 받지 않고 기본 자격 증명 체인
// (운영은 EC2 인스턴스 역할)을 쓴다. 형식이 틀린 값은 백엔드가 시작하지 않게 던진다.
// s3인데 버킷이 없으면 앱은 뜨고 올리기·사진 받기만 503이다(웹 푸시 VAPID와 같은 방식).

export type MediaDriver = 'local' | 's3';

export type MediaConfig = {
  driver: MediaDriver;
  /** 파일 키 접두사 (끝 / 포함). 기본 choidolsang/portfolio/ */
  prefix: string;
  /** 공개 주소 바탕 (끝 / 없음). 예: https://<API_HOST>/choidolsang/public/media */
  publicBaseUrl: string;
  /** local: 저장 폴더 (절대 경로) */
  localDir: string;
  /** s3: 버킷 이름. 없으면 저장소가 꺼진다 */
  s3Bucket: string | null;
  s3Region: string;
};

export const DEFAULT_MEDIA_PREFIX = 'choidolsang/portfolio/';
const DEFAULT_S3_REGION = 'ap-northeast-2';
/** 공개 사진 경로 (PortfolioPublicController) */
export const PUBLIC_MEDIA_ROUTE = 'choidolsang/public/media';

const PREFIX_PATTERN = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)+$/;
// S3 버킷 이름 규칙(3~63자, 소문자·숫자·점·하이픈, 처음과 끝은 글자·숫자)
const BUCKET_PATTERN = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const REGION_PATTERN = /^[a-z]{2}(?:-[a-z]+)+-\d$/;

function clean(value: string | undefined): string {
  return (value ?? '').trim();
}

function readDriver(env: NodeJS.ProcessEnv): MediaDriver {
  const driver = clean(env.MEDIA_STORAGE_DRIVER) || 'local';

  if (driver !== 'local' && driver !== 's3') {
    throw new Error('MEDIA_STORAGE_DRIVER must be "local" or "s3"');
  }

  return driver;
}

function readPrefix(env: NodeJS.ProcessEnv): string {
  const prefix = clean(env.MEDIA_S3_PREFIX) || DEFAULT_MEDIA_PREFIX;

  if (!PREFIX_PATTERN.test(prefix)) {
    throw new Error('MEDIA_S3_PREFIX must be lowercase path segments ending with "/"');
  }

  return prefix;
}

function readPublicBaseUrl(env: NodeJS.ProcessEnv): string {
  const raw = clean(env.MEDIA_PUBLIC_BASE_URL);

  if (!raw) {
    return `http://127.0.0.1:${clean(env.PORT) || '4001'}/${PUBLIC_MEDIA_ROUTE}`;
  }

  let url: URL;

  try {
    url = new URL(raw);
  } catch {
    throw new Error('MEDIA_PUBLIC_BASE_URL must be an absolute URL');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('MEDIA_PUBLIC_BASE_URL must start with https:// or http://');
  }

  if (url.search || url.hash) {
    throw new Error('MEDIA_PUBLIC_BASE_URL must not have a query or a hash');
  }

  return raw.replace(/\/+$/, '');
}

function readBucket(env: NodeJS.ProcessEnv): string | null {
  const bucket = clean(env.MEDIA_S3_BUCKET);

  if (!bucket) {
    return null;
  }

  if (!BUCKET_PATTERN.test(bucket)) {
    throw new Error('MEDIA_S3_BUCKET is not a valid bucket name');
  }

  return bucket;
}

function readRegion(env: NodeJS.ProcessEnv): string {
  const region = clean(env.MEDIA_S3_REGION) || DEFAULT_S3_REGION;

  if (!REGION_PATTERN.test(region)) {
    throw new Error('MEDIA_S3_REGION is not a valid region');
  }

  return region;
}

/** 환경변수에서 설정을 읽는다. 형식이 틀리면 던진다(시작 실패). */
export function readMediaConfig(env: NodeJS.ProcessEnv = process.env): MediaConfig {
  const driver = readDriver(env);

  return {
    driver,
    localDir: resolve(clean(env.MEDIA_LOCAL_DIR) || '.media'),
    prefix: readPrefix(env),
    publicBaseUrl: readPublicBaseUrl(env),
    s3Bucket: driver === 's3' ? readBucket(env) : null,
    s3Region: readRegion(env),
  };
}
