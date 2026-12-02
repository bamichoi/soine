// 문의 번호 입력값 정리. 순수 함수라 단위 테스트에서 바로 부른다.
// 굿플레이스 케이스 번호도 같은 규칙이라 정리 함수는 code-input.ts에 하나로 둔다.
import { CODE_INPUT_PATTERN, normalizeCodeInput } from './code-input.ts';

/** 문의 번호 형식 (백엔드 경로 검사와 같다) */
export const INQUIRY_CODE_PATTERN = CODE_INPUT_PATTERN;

/** 사람이 입력한 문의 번호를 찾을 수 있는 모양으로 정리한다(normalizeCodeInput과 같다). */
export function normalizeInquiryCodeInput(input: string): string | null {
  return normalizeCodeInput(input);
}
