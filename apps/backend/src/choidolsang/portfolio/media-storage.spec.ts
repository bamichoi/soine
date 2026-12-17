import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isSafeStorageKey, LocalMediaStorage } from './media-storage';

describe('local media storage (ADR-0031 결정 5)', () => {
  let root: string;
  let storage: LocalMediaStorage;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'soine-media-'));
    storage = new LocalMediaStorage(join(root, 'media'));
  });

  afterEach(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it('writes, reads and deletes a file', async () => {
    const key = 'choidolsang/portfolio/public/abc/480.webp';
    await storage.put(key, Buffer.from('hello'));

    expect(await storage.getBuffer(key)).toEqual(Buffer.from('hello'));
    const object = await storage.getStream(key);
    expect(object?.contentLength).toBe(5);
    object?.stream.destroy();

    await storage.delete([key, 'choidolsang/portfolio/public/abc/960.webp']);
    expect(await storage.getStream(key)).toBeNull();
  });

  it('returns null for a missing file', async () => {
    expect(await storage.getBuffer('choidolsang/portfolio/public/none/480.webp')).toBeNull();
  });

  it.each([
    '../outside.txt',
    'a/../../outside.txt',
    '/etc/passwd',
    'a//b',
    'a/./b',
    'a/b/',
    'A/b',
    'a\\b',
    'a/b%2f..',
    'a/..',
    '',
  ])('refuses the key %j', async (key) => {
    expect(isSafeStorageKey(key)).toBe(false);
    expect(() => storage.pathOf(key)).toThrow('Unsafe media storage key');
    await expect(storage.getStream(key)).rejects.toThrow('Unsafe media storage key');
    await expect(storage.put(key, Buffer.from('x'))).rejects.toThrow();
  });

  it('never touches files outside its folder', async () => {
    const outside = join(root, 'outside.txt');
    await writeFile(outside, 'keep');

    await expect(storage.delete(['../outside.txt'])).rejects.toThrow();
    expect(await readFile(outside, 'utf8')).toBe('keep');
    expect(existsSync(join(root, 'media'))).toBe(false);
  });
});
