// 문의 번호 입력값 정리. 순수 함수라 단위 테스트에서 바로 부른다.

/** 문의 번호 형식 (백엔드 경로 검사와 같다) */
export const INQUIRY_CODE_PATTERN = /^[0-9A-Z]{1,16}$/;

/**
 * 사람이 입력한 문의 번호를 찾을 수 있는 모양으로 정리한다.
 * 공백·`-`를 지우고 대문자로 바꾼 뒤, 헷갈리는 글자(O→0, I·L→1)를 바꾼다.
 * 문의 번호는 Crockford Base32라 I·L·O·U를 쓰지 않는다(U는 그대로 두어 못 찾음이 된다).
 * 정리한 값이 영문·숫자 1~16자가 아니면 null.
 */
export function normalizeInquiryCodeInput(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');

  return INQUIRY_CODE_PATTERN.test(code) ? code : null;
}
