// 공지 목록. 공지 데이터 소스(백오피스·API)가 생기기 전까지는 빈 목록이다.
export type Notice = {
  id: string;
  title: string;
  /** 게시일 (YYYY-MM-DD) */
  date: string;
};

export const NOTICES: Notice[] = [];
