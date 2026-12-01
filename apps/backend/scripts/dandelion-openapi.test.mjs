// scripts/dandelion-openapi.mjs 시험. 저장소 YAML과 백엔드가 돌려주는 JSON이 같은 내용인지 확인한다.
// 실행: pnpm --filter @soine/backend test (node --test)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { assertLocalRefs, convert, OUTPUT_PATH, SOURCE_PATH } from './dandelion-openapi.mjs';

describe('dandelion-openapi', () => {
  it('keeps the generated JSON in sync with the YAML contract', () => {
    assert.equal(
      readFileSync(OUTPUT_PATH, 'utf8'),
      convert(readFileSync(SOURCE_PATH, 'utf8')),
      'Run `pnpm --filter @soine/backend openapi:dandelion` after editing dandelion.openapi.yaml',
    );
  });

  it('refuses external and broken $ref', () => {
    const base = { components: { schemas: { item: { type: 'string' } } }, openapi: '3.1.0' };

    assert.doesNotThrow(() =>
      assertLocalRefs({ ...base, x: { $ref: '#/components/schemas/item' } }),
    );
    assert.throws(() => assertLocalRefs({ ...base, x: { $ref: 'other.yaml#/item' } }), /\$ref/);
    assert.throws(
      () => assertLocalRefs({ ...base, x: { $ref: '#/components/schemas/missing' } }),
      /\$ref/,
    );
  });

  it('refuses a document that is not OpenAPI 3.1.0', () => {
    assert.throws(() => convert('openapi: 3.0.3\n'), /3\.1\.0/);
  });
});
