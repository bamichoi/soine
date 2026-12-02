import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { normalizeInquiryCodeInput } from './inquiry-code.ts';

describe('normalizeInquiryCodeInput', () => {
  test('공백·하이픈을 지우고 대문자로 바꾼다', () => {
    assert.equal(normalizeInquiryCodeInput('7K3FQ9AM'), '7K3FQ9AM');
    assert.equal(normalizeInquiryCodeInput('7k3f q9am'), '7K3FQ9AM');
    assert.equal(normalizeInquiryCodeInput('7K3F-Q9AM'), '7K3FQ9AM');
    assert.equal(normalizeInquiryCodeInput('  7k3fq9am\t'), '7K3FQ9AM');
  });

  test('헷갈리는 글자를 바꾼다 (O→0, I·L→1)', () => {
    assert.equal(normalizeInquiryCodeInput('o1il'), '0111');
    assert.equal(normalizeInquiryCodeInput('AB0O'), 'AB00');
  });

  test('U는 그대로 둔다', () => {
    assert.equal(normalizeInquiryCodeInput('u7k3'), 'U7K3');
  });

  test('한글·기호가 있거나 비었거나 너무 길면 null', () => {
    assert.equal(normalizeInquiryCodeInput('문의7K3F'), null);
    assert.equal(normalizeInquiryCodeInput('7K3F#Q9'), null);
    assert.equal(normalizeInquiryCodeInput(''), null);
    assert.equal(normalizeInquiryCodeInput(' - '), null);
    assert.equal(normalizeInquiryCodeInput('12345678901234567'), null);
    assert.equal(normalizeInquiryCodeInput('1234567890123456'), '1234567890123456');
  });
});
