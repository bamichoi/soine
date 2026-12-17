import { requestAdminApi } from '@/lib/admin-auth-api';
import type {
  PortfolioPhoto,
  PortfolioSlot,
  PortfolioSlotList,
} from '@/lib/choidolsang-portfolio-types';

// 초이돌상 포트폴리오 관리자 API (ADR-0031 결정 10, packages/api-contract/openapi.yaml).
// 업로드는 multipart 'file' 한 장. 응답 모양은 choidolsang-portfolio-types.ts.

const PORTFOLIO_PATH = 'choidolsang/portfolio';

function slotPath(key: string): string {
  return `${PORTFOLIO_PATH}/slots/${encodeURIComponent(key)}`;
}

function photoPath(photoId: string): string {
  return `${PORTFOLIO_PATH}/photos/${encodeURIComponent(photoId)}`;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function fileBody(file: File): FormData {
  const body = new FormData();
  body.append('file', file);
  return body;
}

export async function listPortfolioSlots(): Promise<PortfolioSlotList> {
  const response = await requestAdminApi(`${PORTFOLIO_PATH}/slots`);
  return (await response.json()) as PortfolioSlotList;
}

export async function getPortfolioSlot(key: string): Promise<PortfolioSlot> {
  const response = await requestAdminApi(slotPath(key));
  return (await response.json()) as PortfolioSlot;
}

/** 사진 올리기. 묶음은 맨 뒤, 낱장은 비어 있을 때만 */
export async function uploadPortfolioPhoto(key: string, file: File): Promise<PortfolioPhoto> {
  const response = await requestAdminApi(`${slotPath(key)}/photos`, {
    body: fileBody(file),
    method: 'POST',
  });
  return (await response.json()) as PortfolioPhoto;
}

/** 사진 파일만 바꾸기 (설명·초점·순서는 그대로) */
export async function replacePortfolioImage(photoId: string, file: File): Promise<PortfolioPhoto> {
  const response = await requestAdminApi(`${photoPath(photoId)}/image`, {
    body: fileBody(file),
    method: 'PUT',
  });
  return (await response.json()) as PortfolioPhoto;
}

export async function putPortfolioMobileImage(
  photoId: string,
  file: File,
): Promise<PortfolioPhoto> {
  const response = await requestAdminApi(`${photoPath(photoId)}/mobile-image`, {
    body: fileBody(file),
    method: 'PUT',
  });
  return (await response.json()) as PortfolioPhoto;
}

export async function deletePortfolioMobileImage(photoId: string): Promise<PortfolioPhoto> {
  const response = await requestAdminApi(`${photoPath(photoId)}/mobile-image`, {
    method: 'DELETE',
  });
  return (await response.json()) as PortfolioPhoto;
}

export type PortfolioPhotoChange = { alt?: string | null; focalX?: number; focalY?: number };

export async function updatePortfolioPhoto(
  photoId: string,
  change: PortfolioPhotoChange,
): Promise<PortfolioPhoto> {
  const response = await requestAdminApi(photoPath(photoId), {
    body: JSON.stringify(change),
    headers: JSON_HEADERS,
    method: 'PATCH',
  });
  return (await response.json()) as PortfolioPhoto;
}

export async function reorderPortfolioPhotos(
  key: string,
  photoIds: string[],
): Promise<PortfolioSlot> {
  const response = await requestAdminApi(`${slotPath(key)}/order`, {
    body: JSON.stringify({ photoIds }),
    headers: JSON_HEADERS,
    method: 'PUT',
  });
  return (await response.json()) as PortfolioSlot;
}

/** 사진 삭제. 파일도 지워지고 되살릴 수 없다. */
export async function deletePortfolioPhoto(photoId: string): Promise<void> {
  await requestAdminApi(photoPath(photoId), { method: 'DELETE' });
}
