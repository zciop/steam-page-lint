// rules/assets.mjs — local Steamworks store-asset rules (SPL-A01 … SPL-A08).
import fs from 'node:fs';
import path from 'node:path';
import { readImageInfo, is16by9 } from '../image.mjs';

const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

/** Recursively collect image files under an assets directory. */
export function scanAssets(dir) {
  const root = path.resolve(dir);
  const files = [];
  const walk = (absDir, relDir) => {
    for (const name of fs.readdirSync(absDir).sort()) {
      if (name.startsWith('.')) continue;
      const abs = path.join(absDir, name);
      const st = fs.statSync(abs);
      if (st.isDirectory()) {
        walk(abs, relDir ? `${relDir}/${name}` : name);
      } else if (IMAGE_EXT.test(name)) {
        files.push({
          rel: relDir ? `${relDir}/${name}` : name,
          abs,
          basename: name,
          ext: path.extname(name).slice(1).toLowerCase(),
          dirRel: relDir,
          info: readImageInfo(abs),
        });
      }
    }
  };
  walk(root, '');
  return { dir: root, files };
}

function kindRegex(kind) {
  return new RegExp(`^${kind}(?:[._-][A-Za-z0-9_-]+)?\\.(png|jpe?g|webp)$`, 'i');
}

/** Files whose basename matches a Steamworks asset kind (e.g. header_capsule). */
export function findAssetFiles(assets, kind) {
  const re = kindRegex(kind);
  const hits = assets.files.filter((f) => re.test(f.basename));
  // prefer the canonical un-suffixed name, then alphabetical (rel)
  hits.sort((a, b) => {
    const aExact = new RegExp(`^${kind}\\.`, 'i').test(a.basename) ? 0 : 1;
    const bExact = new RegExp(`^${kind}\\.`, 'i').test(b.basename) ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    return a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0;
  });
  return hits;
}

export function findScreenshotFiles(assets) {
  return assets.files.filter((f) => {
    const top = (f.dirRel || '').split('/')[0].toLowerCase();
    if (top === 'screenshots' || top === 'screenshot') return true;
    return /^(screenshot|ss)[._-]?\d*\.(png|jpe?g|webp)$/i.test(f.basename);
  });
}

function dims(info) {
  return info ? `${info.width}×${info.height}` : '알 수 없음';
}

function checkFixedShape(assets, kind, spec) {
  const candidates = findAssetFiles(assets, kind);
  if (candidates.length === 0) {
    return [{
      message: `필수 자산 누락: ${spec.label} (${spec.width}×${spec.height}${spec.ext ? `, .${spec.ext}` : ''})`,
      evidence: `assets/${kind}.* 파일 없음`,
      suggestion: `Steamworks 업로드 폴더에 ${kind}.${spec.ext || 'png'} (${spec.width}×${spec.height})를 넣으세요.`,
    }];
  }
  const file = candidates[0];
  const issues = [];
  const info = file.info;
  if (!info) {
    issues.push({
      file: file.rel,
      message: `${file.rel}: 이미지 헤더를 읽을 수 없어 해상도를 확인할 수 없습니다 (PNG/JPG/WEBP만 지원)`,
      evidence: `${file.rel} → unreadable header`,
    });
    return issues;
  }
  if (spec.logoSize) {
    if (info.width !== 1280 && info.height !== 720) {
      issues.push({
        file: file.rel,
        message: `${file.rel}: ${dims(info)} — 가로 1280 또는 세로 720 필요`,
        evidence: `${file.rel} → ${dims(info)}`,
      });
    }
  } else if (info.width !== spec.width || info.height !== spec.height) {
    issues.push({
      file: file.rel,
      message: `${file.rel}: ${dims(info)} — ${spec.width}×${spec.height} 정확히 필요합니다`,
      evidence: `${file.rel} → ${dims(info)} (expected ${spec.width}×${spec.height})`,
      suggestion: `${spec.width}×${spec.height}로 다시 내보내세요.`,
    });
  }
  if (spec.ext && file.ext !== spec.ext) {
    issues.push({
      file: file.rel,
      message: `${file.rel}: .${file.ext} 형식 — .${spec.ext} 필요`,
      evidence: `${file.rel} → .${file.ext}`,
    });
  }
  if (spec.alpha && !info.hasAlpha) {
    issues.push({
      file: file.rel,
      message: `${file.rel}: 알파 채널(투명 배경)이 없습니다`,
      evidence: `${file.rel} colorType=${info.colorType ?? 'n/a'}`,
      suggestion: '투명 배경 PNG(RGBA)로 내보내세요.',
    });
  }
  return issues;
}

function a01(ctx) {
  return { issues: checkFixedShape(ctx.assets, 'header_capsule', { label: 'Header capsule', width: 920, height: 430 }) };
}
function a02(ctx) {
  return { issues: checkFixedShape(ctx.assets, 'small_capsule', { label: 'Small capsule', width: 462, height: 174 }) };
}
function a03(ctx) {
  return { issues: checkFixedShape(ctx.assets, 'main_capsule', { label: 'Main capsule', width: 1232, height: 706 }) };
}
function a04(ctx) {
  return { issues: checkFixedShape(ctx.assets, 'vertical_capsule', { label: 'Vertical capsule', width: 748, height: 896 }) };
}
function a05(ctx) {
  return { issues: checkFixedShape(ctx.assets, 'library_capsule', { label: 'Library capsule', width: 600, height: 900 }) };
}
function a06(ctx) {
  return {
    issues: checkFixedShape(ctx.assets, 'library_hero', {
      label: 'Library hero', width: 3840, height: 1240, ext: 'png',
    }),
  };
}
function a07(ctx) {
  return {
    issues: checkFixedShape(ctx.assets, 'library_logo', {
      label: 'Library logo', width: 1280, height: 720, ext: 'png', alpha: true, logoSize: true,
    }),
  };
}

function a08(ctx) {
  const shots = findScreenshotFiles(ctx.assets);
  const issues = [];
  if (shots.length < 5) {
    issues.push({
      message: `스크린샷 파일이 ${shots.length}장뿐입니다 (최소 5장 필요)`,
      evidence: `screenshots/* count == ${shots.length}`,
    });
  }
  for (const f of shots) {
    if (!f.info) {
      issues.push({
        file: f.rel,
        message: `${f.rel}: 이미지 헤더를 읽을 수 없습니다`,
        evidence: `${f.rel} → unreadable header`,
      });
      continue;
    }
    const { width, height } = f.info;
    if (width < 1920 || height < 1080 || !is16by9(width, height)) {
      issues.push({
        file: f.rel,
        message: `${f.rel}: ${width}×${height} — 1920×1080 이상 16:9 필요`,
        evidence: `${f.rel} → ${width}x${height}`,
      });
    }
  }
  return { issues };
}

export const ASSET_RULES = [
  {
    id: 'SPL-A01', title: 'Header capsule 920×430', severity: 'error', mode: 'assets',
    description: 'header_capsule.* is exactly 920×430.', reference: 'Steamworks: Store Graphical Assets', eval: a01,
  },
  {
    id: 'SPL-A02', title: 'Small capsule 462×174', severity: 'error', mode: 'assets',
    description: 'small_capsule.* is exactly 462×174.', reference: 'Steamworks: Store Graphical Assets', eval: a02,
  },
  {
    id: 'SPL-A03', title: 'Main capsule 1232×706', severity: 'error', mode: 'assets',
    description: 'main_capsule.* is exactly 1232×706.', reference: 'Steamworks: Store Graphical Assets', eval: a03,
  },
  {
    id: 'SPL-A04', title: 'Vertical capsule 748×896', severity: 'error', mode: 'assets',
    description: 'vertical_capsule.* is exactly 748×896.', reference: 'Steamworks: Store Graphical Assets', eval: a04,
  },
  {
    id: 'SPL-A05', title: 'Library capsule 600×900', severity: 'error', mode: 'assets',
    description: 'library_capsule.* is exactly 600×900.', reference: 'Steamworks: Library Assets', eval: a05,
  },
  {
    id: 'SPL-A06', title: 'Library hero 3840×1240 (.png)', severity: 'error', mode: 'assets',
    description: 'library_hero.png is exactly 3840×1240 PNG.', reference: 'Steamworks: Library Assets', eval: a06,
  },
  {
    id: 'SPL-A07', title: 'Library logo PNG(투명) 1280×720', severity: 'error', mode: 'assets',
    description: 'library_logo.png is a transparent PNG, 1280 wide or 720 tall.', reference: 'Steamworks: Library Assets', eval: a07,
  },
  {
    id: 'SPL-A08', title: '스크린샷 파일 세트', severity: 'error', mode: 'assets',
    description: 'screenshots/ has at least 5 images, each ≥1920×1080 and 16:9.', reference: 'Steamworks: Store Graphical Assets', eval: a08,
  },
];
