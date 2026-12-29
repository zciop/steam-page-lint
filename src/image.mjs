// image.mjs — zero-dependency PNG/JPEG header reader (dimensions + alpha).
import fs from 'node:fs';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPng(buf) {
  if (buf.length < 33) return null;
  if (!buf.subarray(0, 8).equals(PNG_SIG)) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  let hasAlpha = colorType === 4 || colorType === 6;
  if (colorType === 3) {
    // indexed color: transparency only when a tRNS chunk exists
    hasAlpha = buf.includes('tRNS');
  }
  return { format: 'png', width, height, bitDepth, colorType, hasAlpha };
}

function readJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let off = 2;
  while (off + 9 < buf.length) {
    if (buf[off] !== 0xff) { off++; continue; }
    let marker = buf[off + 1];
    off += 2;
    while (marker === 0xff) { marker = buf[off]; off++; } // fill bytes
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
    if (off + 1 >= buf.length) break;
    const len = buf.readUInt16BE(off);
    if (len < 2) break;
    const isSof = (marker >= 0xc0 && marker <= 0xcf) && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      if (off + 7 > buf.length) break;
      const height = buf.readUInt16BE(off + 3);
      const width = buf.readUInt16BE(off + 5);
      return { format: 'jpeg', width, height, bitDepth: buf[off + 2], colorType: null, hasAlpha: false };
    }
    off += len;
  }
  return null;
}

function readWebp(buf) {
  if (buf.length < 30) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    const flags = buf[20];
    return { format: 'webp', width, height, bitDepth: 8, colorType: null, hasAlpha: Boolean(flags & 0x10) };
  }
  if (chunk === 'VP8 ') {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { format: 'webp', width, height, bitDepth: 8, colorType: null, hasAlpha: false };
  }
  if (chunk === 'VP8L') {
    const b = buf.readUInt32LE(21);
    const width = (b & 0x3fff) + 1;
    const height = ((b >> 14) & 0x3fff) + 1;
    const hasAlpha = Boolean((b >> 28) & 1);
    return { format: 'webp', width, height, bitDepth: 8, colorType: null, hasAlpha };
  }
  return null;
}

/** Parse an image buffer. Returns { format, width, height, hasAlpha } or null. */
export function readImageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  return readPng(buf) || readJpeg(buf) || readWebp(buf);
}

/** Read only the leading bytes of a file (enough for PNG/JPEG/WebP headers). */
export function readImageInfo(filePath, { maxBytes = 512 * 1024 } = {}) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, maxBytes);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, 0);
    const info = readImageBuffer(buf);
    if (!info) {
      // JPEG SOF can sit after large EXIF headers — fall back to the whole file.
      if (size > maxBytes) {
        return readImageBuffer(fs.readFileSync(filePath));
      }
      return null;
    }
    return info;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* ignore */ } }
  }
}

/** True when the image aspect ratio matches 16:9 within tolerance. */
export function is16by9(width, height, tolerance = 0.01) {
  if (!width || !height) return false;
  return Math.abs(width / height - 16 / 9) <= tolerance;
}
