import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import {
  AGENT_MARKDOWN_OPTIONS,
  agentUrlTransform,
  classifyHref,
  createSecureMarkdownComponents,
  stripSourceMarkers,
} from './agent-markdown-rules.ts';

/** 시험용 앱 안 링크(next/link 대신) */
function TestLink({ href, children }: { href: string; children?: ReactNode }) {
  return createElement('a', { 'data-internal': 'true', href }, children);
}

function render(markdown: string): string {
  return renderToStaticMarkup(
    createElement(
      Markdown,
      { ...AGENT_MARKDOWN_OPTIONS, components: createSecureMarkdownComponents(TestLink, 'link') },
      markdown,
    ),
  );
}

describe('링크 주소 가르기', () => {
  test('앱 안 주소·http·https만 링크', () => {
    assert.deepEqual(classifyHref('/choidolsang/reservations/VQR8GVCP'), {
      href: '/choidolsang/reservations/VQR8GVCP',
      kind: 'internal',
    });
    assert.deepEqual(classifyHref('https://example.com/a'), {
      href: 'https://example.com/a',
      kind: 'external',
    });
    assert.equal(classifyHref('http://example.com').kind, 'external');
  });

  test('javascript·data·mailto·프로토콜 상대 주소는 글자로만', () => {
    for (const href of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html;base64,AAAA',
      'mailto:a@b.c',
      '//evil.example',
      '/\\evil.example',
      'vbscript:x',
      '',
      '예약',
    ]) {
      assert.equal(classifyHref(href).kind, 'text', href);
      assert.equal(agentUrlTransform(href), '', href);
    }
  });
});

describe('마크다운 그리기 보안', () => {
  test('원문 HTML은 그리지도, 글자로 보이지도 않는다', () => {
    const html = render(
      '앞 <script>alert(1)</script> <b>굵게</b> 뒤\n\n<div onclick="x">블록</div>',
    );

    assert.doesNotMatch(html, /<script/);
    assert.doesNotMatch(html, /<b>/);
    assert.doesNotMatch(html, /onclick/);
    assert.doesNotMatch(html, /&lt;script/);
    assert.match(html, /앞/);
  });

  test('밖 링크는 새 탭 + noopener noreferrer', () => {
    const html = render('[단델리온](https://example.com/doc)');

    assert.match(html, /href="https:\/\/example.com\/doc"/);
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener noreferrer"/);
  });

  test('앱 안 링크는 앱 링크 부품으로', () => {
    const html = render('[예약 보기](/choidolsang/reservations/VQR8GVCP)');

    assert.match(html, /data-internal="true"/);
    assert.doesNotMatch(html, /target="_blank"/);
  });

  test('javascript: 링크는 a 없이 글자만', () => {
    const html = render('[눌러](javascript:alert(1)) [데이터](data:text/html,x)');

    assert.doesNotMatch(html, /<a/);
    assert.doesNotMatch(html, /javascript/);
    assert.match(html, /눌러/);
  });

  test('이미지는 불러오지 않고 대체 글자만', () => {
    const html = render('![영수증](https://example.com/a.png)');

    assert.doesNotMatch(html, /<img/);
    assert.doesNotMatch(html, /example.com/);
    assert.match(html, /영수증/);
  });

  test('GFM 표는 그린다', () => {
    const html = render('| 번호 | 금액 |\n| --- | --- |\n| A1 | 50,000원 |');

    assert.match(html, /<table>/);
    assert.match(html, /50,000원/);
  });
});

describe('출처 번호 숨기기', () => {
  test('[Q1][Q2] 같은 출처 번호와 앞 공백을 지운다', () => {
    assert.equal(
      stripSourceMarkers('성사율은 5.9%입니다. [Q1][Q2]\n출처: 성사 건수 [Q1], 전체 [Q12].'),
      '성사율은 5.9%입니다.\n출처: 성사 건수, 전체.',
    );
  });

  test('링크와 다른 대괄호는 그대로 둔다', () => {
    assert.equal(
      stripSourceMarkers('[Q1](/choidolsang) [참고] [q1]'),
      '[Q1](/choidolsang) [참고] [q1]',
    );
  });
});
