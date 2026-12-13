// HTTP met lokale cache en automatische gzip-detectie.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {CACHE, ensureDir} from './geo.mjs';

export async function fetchCached(url, {sub = 'http', body = null, method = 'GET', headers = {}, retries = 4} = {}) {
  const key = crypto.createHash('sha1').update(method + url + (body || '')).digest('hex');
  const ext = path.extname(new URL(url).pathname).slice(0, 6) || '.bin';
  const file = path.join(ensureDir(path.join(CACHE, sub)), key + ext);
  if (fs.existsSync(file)) return gunzipMaybe(fs.readFileSync(file));
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {method, body, headers: {'User-Agent': 'rotterdam-worldgen/1.0', ...headers}});
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(file, buf);
      return gunzipMaybe(buf);
    } catch (e) {
      lastErr = e;
      await new Promise(r => setTimeout(r, 1500 * (i + 1) ** 2));
    }
  }
  throw lastErr;
}
export function gunzipMaybe(buf) {
  if (buf && buf[0] === 0x1f && buf[1] === 0x8b) return zlib.gunzipSync(buf);
  return buf;
}
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0, done = 0;
  const workers = Array.from({length: n}, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k], k);
      done++;
      if (done % 50 === 0) process.stdout.write(`  ${done}/${items.length}\n`);
    }
  });
  await Promise.all(workers);
  return out;
}
