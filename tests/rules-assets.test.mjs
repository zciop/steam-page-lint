import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scanAssets, findAssetFiles, findScreenshotFiles } from '../src/api.mjs';
import { makeAssetsDir, goodAssetBuffers, pngStub, jpegStub, runRule } from './helpers.mjs';

function assetsCtx(files) {
  const dir = makeAssetsDir(files);
  const assets = scanAssets(dir);
  return { ctx: { assets }, dir };
}

function withCleanup(dir, fn) {
  try { return fn(); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('assets: complete good asset set passes all 8 asset rules', () => {
  const { ctx, dir } = assetsCtx(goodAssetBuffers());
  withCleanup(dir, () => {
    for (const id of ['SPL-A01', 'SPL-A02', 'SPL-A03', 'SPL-A04', 'SPL-A05', 'SPL-A06', 'SPL-A07', 'SPL-A08']) {
      const out = runRule(id, ctx);
      assert.equal(out.issues.length, 0, `${id}: ${JSON.stringify(out.issues)}`);
    }
  });
});

test('assets: findAssetFiles prefers the canonical name and matches suffixed variants', () => {
  const { ctx, dir } = assetsCtx({
    ...goodAssetBuffers(),
    'header_capsule_2x.png': pngStub(1840, 860),
  });
  withCleanup(dir, () => {
    const hits = findAssetFiles(ctx.assets, 'header_capsule');
    assert.equal(hits.length, 2);
    assert.equal(hits[0].basename, 'header_capsule.png');
    const shots = findScreenshotFiles(ctx.assets);
    assert.equal(shots.length, 5);
  });
});

test('assets: SPL-A01 header capsule — missing, wrong size, exact size', () => {
  {
    const files = goodAssetBuffers();
    delete files['header_capsule.png'];
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A01', ctx);
      assert.equal(out.issues.length, 1);
      assert.match(out.issues[0].message, /필수 자산 누락: Header capsule \(920×430\)/);
    });
  }
  {
    const files = { ...goodAssetBuffers(), 'header_capsule.png': pngStub(900, 400) };
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A01', ctx);
      assert.equal(out.issues.length, 1);
      assert.match(out.issues[0].message, /900×400 — 920×430/);
      assert.equal(out.issues[0].file, 'header_capsule.png');
    });
  }
  {
    const files = { ...goodAssetBuffers(), 'header_capsule.jpg': jpegStub(920, 430) };
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      assert.equal(runRule('SPL-A01', ctx).issues.length, 0);
    });
  }
});

test('assets: SPL-A02…A05 exact dimensions enforced', () => {
  const cases = [
    ['SPL-A02', 'small_capsule.png', 462, 174],
    ['SPL-A03', 'main_capsule.png', 1232, 706],
    ['SPL-A04', 'vertical_capsule.png', 748, 896],
    ['SPL-A05', 'library_capsule.png', 600, 900],
  ];
  for (const [id, file, w, h] of cases) {
    const bad = { ...goodAssetBuffers(), [file]: pngStub(w - 10, h) };
    const { ctx, dir } = assetsCtx(bad);
    withCleanup(dir, () => {
      const out = runRule(id, ctx);
      assert.equal(out.issues.length, 1, id);
      assert.match(out.issues[0].message, new RegExp(`${w - 10}×${h} — ${w}×${h}`));
    });
  }
});

test('assets: SPL-A06 library hero requires 3840×1240 PNG', () => {
  {
    const files = { ...goodAssetBuffers(), 'library_hero.png': pngStub(1920, 620) };
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A06', ctx);
      assert.equal(out.issues.length, 1);
      assert.match(out.issues[0].message, /1920×620 — 3840×1240/);
    });
  }
  {
    const files = goodAssetBuffers();
    delete files['library_hero.png'];
    files['library_hero.jpg'] = jpegStub(3840, 1240);
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A06', ctx);
      assert.equal(out.issues.length, 1);
      assert.match(out.issues[0].message, /\.jpg 형식 — \.png 필요/);
    });
  }
});

test('assets: SPL-A07 library logo needs PNG with alpha and 1280×720 constraint', () => {
  {
    const files = { ...goodAssetBuffers(), 'library_logo.png': pngStub(1280, 720, { colorType: 2 }) };
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A07', ctx);
      assert.equal(out.issues.length, 1);
      assert.match(out.issues[0].message, /알파 채널/);
    });
  }
  {
    const files = { ...goodAssetBuffers(), 'library_logo.png': pngStub(1280, 500, { colorType: 6 }) };
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      assert.equal(runRule('SPL-A07', ctx).issues.length, 0);
    });
  }
  {
    const files = { ...goodAssetBuffers(), 'library_logo.png': pngStub(1000, 500, { colorType: 2 }) };
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A07', ctx);
      assert.equal(out.issues.length, 2);
    });
  }
});

test('assets: SPL-A08 screenshot set — count and per-file resolution/aspect checks', () => {
  {
    const files = goodAssetBuffers();
    delete files['screenshots/ss_05.png'];
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A08', ctx);
      assert.equal(out.issues.length, 1);
      assert.match(out.issues[0].message, /4장뿐입니다/);
    });
  }
  {
    const files = {
      ...goodAssetBuffers(),
      'screenshots/ss_02.png': pngStub(1280, 720),
      'screenshots/ss_03.png': pngStub(1920, 1200),
    };
    const { ctx, dir } = assetsCtx(files);
    withCleanup(dir, () => {
      const out = runRule('SPL-A08', ctx);
      assert.equal(out.issues.length, 2);
      assert.ok(out.issues.every((i) => i.file));
    });
  }
});

test('assets: unreadable image file is reported instead of silently passing', () => {
  const files = { ...goodAssetBuffers(), 'header_capsule.png': Buffer.from('not a png') };
  const { ctx, dir } = assetsCtx(files);
  withCleanup(dir, () => {
    const out = runRule('SPL-A01', ctx);
    assert.equal(out.issues.length, 1);
    assert.match(out.issues[0].message, /이미지 헤더를 읽을 수 없어/);
  });
});
