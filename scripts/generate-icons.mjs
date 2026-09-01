/**
 * Generates the PWA icons with no image dependencies.
 *
 * The mark is a white disc split by a vertical gap — a shared cost divided in
 * two — on the app's black background. Run: node scripts/generate-icons.mjs
 */
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

function png(size, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(pixels, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Coverage-based antialiasing: sample each pixel on a 3x3 grid. */
function render(size, maskable) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  const centre = size / 2;
  // A maskable icon must keep its mark inside the safe zone (80% circle).
  const radius = size * (maskable ? 0.26 : 0.34);
  const gap = size * (maskable ? 0.045 : 0.06);

  const inMark = (x, y) => {
    const dx = x - centre;
    const dy = y - centre;
    if (dx * dx + dy * dy > radius * radius) return false;
    return Math.abs(dx) > gap / 2;
  };

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    rows[rowStart] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < 3; sy++) {
        for (let sx = 0; sx < 3; sx++) {
          if (inMark(x + (sx + 0.5) / 3, y + (sy + 0.5) / 3)) hits++;
        }
      }
      const value = Math.round((hits / 9) * 255);
      const i = rowStart + 1 + x * 4;
      rows[i] = value;
      rows[i + 1] = value;
      rows[i + 2] = value;
      rows[i + 3] = 255; // opaque black background
    }
  }
  return rows;
}

mkdirSync("public/icons", { recursive: true });

const targets = [
  { file: "public/icons/icon-192.png", size: 192, maskable: false },
  { file: "public/icons/icon-512.png", size: 512, maskable: false },
  { file: "public/icons/maskable-512.png", size: 512, maskable: true },
  { file: "public/icons/apple-touch-icon.png", size: 180, maskable: false },
];

for (const { file, size, maskable } of targets) {
  writeFileSync(file, png(size, render(size, maskable)));
  console.log(`wrote ${file} (${size}x${size})`);
}
