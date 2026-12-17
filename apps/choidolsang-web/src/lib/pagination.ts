// 목록 쪽 나눔 계산. 주소의 ?page= 값은 믿지 않고 1 ~ 마지막 쪽 안으로 맞춘다.

export type Page<T> = {
  items: T[];
  page: number;
  totalPages: number;
};

/** 주소 값(문자열·배열·없음)을 1 이상의 정수 쪽 번호로 읽는다. 틀린 값은 1. */
export function readPageParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

export function paginate<T>(items: T[], requestedPage: number, pageSize: number): Page<T> {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(requestedPage)), totalPages);
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page, totalPages };
}
