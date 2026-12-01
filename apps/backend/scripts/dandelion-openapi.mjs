#!/usr/bin/env node
// 단델리온 연동 API 명세를 YAML에서 JSON으로 바꾼다 (ADR-0020, Issue #54).
// 원본: packages/api-contract/dandelion.openapi.yaml
// 결과: apps/backend/src/integrations/dandelion/openapi/dandelion-openapi.generated.json
//
// 결과 JSON은 저장소에 함께 올린다. 백엔드가 이 파일을 import하므로 nest build가 dist에 넣고,
// Docker 이미지는 dist를 복사하므로 따로 YAML 파서·원본 YAML 없이 같은 문서를 돌려준다.
// YAML을 고치면 이 스크립트를 다시 돌린다. 두 파일이 다르면 `pnpm test`(dandelion-openapi.test.mjs)가 실패한다.
//
// 사용법 (apps/backend에서):
//   pnpm openapi:dandelion            JSON을 다시 만든다
//   node scripts/dandelion-openapi.mjs --check   다르면 1로 끝난다(파일은 바꾸지 않는다)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));

export const SOURCE_PATH = resolve(here, '../../../packages/api-contract/dandelion.openapi.yaml');
export const OUTPUT_PATH = resolve(
  here,
  '../src/integrations/dandelion/openapi/dandelion-openapi.generated.json',
);

/** 문서 안의 모든 $ref 값을 모은다. */
export function collectRefs(node, found = []) {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectRefs(item, found);
    }
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') {
        found.push(value);
      } else {
        collectRefs(value, found);
      }
    }
  }

  return found;
}

/** `#/a/b` 같은 문서 안 포인터를 푼다. 못 풀면 undefined. */
export function resolvePointer(document, ref) {
  if (!ref.startsWith('#/')) {
    return undefined;
  }

  let node = document;

  for (const raw of ref.slice(2).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');

    if (!node || typeof node !== 'object' || !Object.hasOwn(node, key)) {
      return undefined;
    }

    node = node[key];
  }

  return node;
}

/** 외부 파일 $ref가 없고 모든 $ref가 문서 안에서 풀리는지 본다. 문제가 있으면 던진다. */
export function assertLocalRefs(document) {
  const broken = collectRefs(document).filter((ref) => resolvePointer(document, ref) === undefined);

  if (broken.length > 0) {
    throw new Error(`$ref must point inside the document: ${[...new Set(broken)].join(', ')}`);
  }
}

export function convert(yamlText) {
  const document = parse(yamlText);

  if (document?.openapi !== '3.1.0') {
    throw new Error('dandelion.openapi.yaml must be OpenAPI 3.1.0');
  }

  assertLocalRefs(document);
  return `${JSON.stringify(document, null, 2)}\n`;
}

function main() {
  const expected = convert(readFileSync(SOURCE_PATH, 'utf8'));

  if (process.argv.includes('--check')) {
    const current = readFileSync(OUTPUT_PATH, 'utf8');

    if (current !== expected) {
      process.stderr.write('dandelion-openapi: JSON is out of date. Run pnpm openapi:dandelion\n');
      process.exit(1);
    }

    return;
  }

  writeFileSync(OUTPUT_PATH, expected);
  process.stdout.write(`dandelion-openapi: wrote ${OUTPUT_PATH}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`dandelion-openapi: ${error.message}\n`);
    process.exit(1);
  }
}
