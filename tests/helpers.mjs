// tests/helpers.mjs — shared helpers for rule, reporter and CLI tests.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { RULE_MAP, parseSupportedLanguages } from '../src/api.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NOW = new Date('2026-12-30T00:00:00.000Z');

let counter = 0;

export function makeTempDir(prefix = 't') {
  const dir = path.join(ROOT, '.test-tmp', `${prefix}-${process.pid}-${Date.now()}-${counter++}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

// ---------- tiny image stubs for asset-rule tests ----------
/** A 33-byte PNG header stub (signature + IHDR) — enough for readImageBuffer. */
export function pngStub(width, height, { colorType = 2 } = {}) {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = colorType;
  return buf;
}

export function jpegStub(width, height) {
  const sof = Buffer.alloc(19);
  sof[0] = 0xff; sof[1] = 0xc0; sof.writeUInt16BE(17, 2); sof[4] = 8;
  sof.writeUInt16BE(height, 5); sof.writeUInt16BE(width, 7); sof[9] = 3;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]);
}

/** Real (valid) solid-color PNG built with zlib — used by the fixture generator test. */
export function realPng(width, height, { alpha = false } = {}) {
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = (b) => {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };
  const bpp = alpha ? 4 : 3;
  const stride = width * bpp + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    for (let x = 0; x < width; x++) {
      const o = row + 1 + x * bpp;
      raw[o] = 90; raw[o + 1] = 130; raw[o + 2] = 170;
      if (alpha) raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- context builders for rule tests ----------
export function baseData(overrides = {}) {
  return {
    type: 'game',
    steam_appid: 123456,
    name: 'Test Game',
    short_description: 'A short and clean English description for testing store rules.',
    detailed_description: '<p>About text that is fine for tag balance checks.</p>',
    about_the_game: '<p>About text that is fine for tag balance checks.</p>',
    supported_languages: 'English, Korean, Japanese, Simplified Chinese',
    screenshots: Array.from({ length: 5 }, (_, i) => ({
      id: i,
      path_full: `https://cdn.example.steamstatic.com/steam/apps/123456/aa${i}/ss_aa${i}.1920x1080.jpg?t=1`,
    })),
    movies: [{ id: 1, name: 'Trailer' }],
    genres: [{ id: '4', description: 'Casual' }],
    release_date: { coming_soon: false, date: 'Nov 20, 2026' },
    pc_requirements: { minimum: '<strong>Minimum:</strong><br>OS: Windows 10' },
    mac_requirements: { minimum: '' },
    linux_requirements: { minimum: '' },
    price_overview: { currency: 'USD', final: 999, final_formatted: '$9.99' },
    is_free: false,
    platforms: { windows: true, mac: false, linux: false },
    ...overrides,
  };
}

export function ctxWith(dataByLang, extra = {}) {
  const langs = Object.keys(dataByLang);
  const aboutByLang = {};
  for (const [lang, data] of Object.entries(dataByLang)) {
    if (data && data.detailed_description !== undefined) aboutByLang[lang] = data.detailed_description;
  }
  const src = dataByLang.en || dataByLang[langs[0]];
  return {
    appid: 123456,
    langs,
    sourceLang: 'en',
    dataByLang,
    storePages: {},
    aboutByLang,
    supportedLangs: parseSupportedLanguages(src && src.supported_languages),
    assets: null,
    now: NOW,
    ...extra,
  };
}

/** Evaluate one rule directly with a ctx. */
export function runRule(ruleId, ctx) {
  const rule = RULE_MAP.get(ruleId);
  if (!rule) throw new Error(`unknown rule ${ruleId}`);
  return rule.eval(ctx) || { issues: [] };
}

/** Evaluate a rule in a one-language (en) context with overrides applied to the data. */
export function runRemote(ruleId, overrides = {}, extra = {}) {
  const data = baseData(overrides);
  const ctx = ctxWith({ en: data }, extra);
  return runRule(ruleId, ctx);
}

/** Build a good/bad sample asset directory in a temp dir. Returns dir. */
export function makeAssetsDir(files) {
  const dir = makeTempDir('assets');
  for (const [name, content] of Object.entries(files)) {
    const abs = path.join(dir, name);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

/** Standard good asset set: buffers keyed by asset path. */
export function goodAssetBuffers() {
  return {
    'header_capsule.png': pngStub(920, 430),
    'small_capsule.png': pngStub(462, 174),
    'main_capsule.png': pngStub(1232, 706),
    'vertical_capsule.png': pngStub(748, 896),
    'library_capsule.png': pngStub(600, 900),
    'library_hero.png': pngStub(3840, 1240),
    'library_logo.png': pngStub(1280, 720, { colorType: 6 }),
    'screenshots/ss_01.png': pngStub(1920, 1080),
    'screenshots/ss_02.png': pngStub(1920, 1080),
    'screenshots/ss_03.png': pngStub(1920, 1080),
    'screenshots/ss_04.png': pngStub(1920, 1080),
    'screenshots/ss_05.png': pngStub(1920, 1080),
  };
}
