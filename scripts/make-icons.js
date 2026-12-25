// Draws the home-screen icons: a masala dabba on dark green. Run again only if the mark changes.
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { SPICES } from '../public/js/kit.js';
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), SPOTS = [[0, 0], ...[0, 1, 2, 3, 4, 5].map((i) => [56 * Math.sin(i * Math.PI / 3), -56 * Math.cos(i * Math.PI / 3)])];
function at(x, y) { // 200 units wide, centred, drawn at 78% so phones can crop it
  const X = x / 0.78, Y = y / 0.78, d = Math.hypot(X, Y); if (d > 97) return rgb('#14241D'); if (d > 88) return rgb('#DCE4E1');
  for (const [i, [a, b]] of SPOTS.entries()) { const e = Math.hypot(X - a, Y - b); if (e < 21.5) return rgb(SPICES[i]); if (e < 26) return rgb('#EDF2F0'); }
  return rgb('#BFCAC6');
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size), N = 3;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const sum = [0, 0, 0]; for (let j = 0; j < N * N; j++) at(((x + (j % N + .5) / N) / size - .5) * 200, ((y + (Math.floor(j / N) + .5) / N) / size - .5) * 200).forEach((v, k) => { sum[k] += v; }); raw.set(sum.map((v) => Math.round(v / N / N)), y * (size * 3 + 1) + 1 + x * 3); }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size); head.writeUInt32BE(size, 4); head.set([8, 2], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
for (const size of [180, 192, 512]) writeFileSync(new URL(`../public/icons/${size}.png`, import.meta.url), png(size));
