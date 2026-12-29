import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readImageBuffer, readImageInfo, is16by9, scanAssets } from '../src/api.mjs';
import { pngStub, jpegStub, realPng, makeTempDir } from './helpers.mjs';

test('image: PNG IHDR dimensions and alpha detection', () => {
  const rgb = readImageBuffer(pngStub(920, 430, { colorType: 2 }));
  assert.deepEqual({ format: rgb.format, width: rgb.width, height: rgb.height, hasAlpha: rgb.hasAlpha }, { format: 'png', width: 920, height: 430, hasAlpha: false });
  const rgba = readImageBuffer(pngStub(1280, 720, { colorType: 6 }));
  assert.equal(rgba.hasAlpha, true);
  const grayAlpha = readImageBuffer(pngStub(128, 128, { colorType: 4 }));
  assert.equal(grayAlpha.hasAlpha, true);
});

test('image: JPEG SOF0 dimensions', () => {
  const info = readImageBuffer(jpegStub(1920, 1080));
  assert.equal(info.format, 'jpeg');
  assert.equal(info.width, 1920);
  assert.equal(info.height, 1080);
  assert.equal(info.hasAlpha, false);
});

test('image: real zlib-compressed PNG is read correctly', () => {
  const tmp = makeTempDir('img');
  const p = path.join(tmp, 'logo.png');
  fs.writeFileSync(p, realPng(64, 32, { alpha: true }));
  const info = readImageInfo(p);
  assert.equal(info.width, 64);
  assert.equal(info.height, 32);
  assert.equal(info.hasAlpha, true);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('image: non-image / truncated input returns null', () => {
  assert.equal(readImageBuffer(Buffer.from('not an image at all')), null);
  assert.equal(readImageBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47])), null);
  assert.equal(readImageInfo('/definitely/does/not/exist.png'), null);
});

test('image: is16by9 tolerance', () => {
  assert.equal(is16by9(1920, 1080), true);
  assert.equal(is16by9(2560, 1440), true);
  assert.equal(is16by9(1280, 720), true);
  assert.equal(is16by9(1920, 1200), false);
  assert.equal(is16by9(920, 430), false);
  assert.equal(is16by9(0, 1080), false);
});

test('image: scanAssets walks subdirectories and skips non-images', () => {
  const dir = makeTempDir('scan');
  fs.writeFileSync(path.join(dir, 'header_capsule.png'), pngStub(920, 430));
  fs.mkdirSync(path.join(dir, 'screenshots'));
  fs.writeFileSync(path.join(dir, 'screenshots', 'ss_01.png'), pngStub(1920, 1080));
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'ignore me');
  const assets = scanAssets(dir);
  assert.equal(assets.files.length, 2);
  assert.deepEqual(assets.files.map((f) => f.rel).sort(), ['header_capsule.png', 'screenshots/ss_01.png']);
  assert.equal(assets.files.find((f) => f.rel === 'screenshots/ss_01.png').dirRel, 'screenshots');
  fs.rmSync(dir, { recursive: true, force: true });
});
