import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, stat, rename } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

const url =
  'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf';
const target = '.tools/qwen.gguf',
  part = target + '.part';
const sha = '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db';
const exists = async (path) => stat(path).catch(() => null);
await mkdir('.tools', { recursive: true });
const current = await exists(target);
if (!current) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const start = (await exists(part))?.size ?? 0;
    if (start === 491400032) break;
    try {
      const r = await fetch(url, { headers: { Range: 'bytes=' + start + '-' } });
      if (!r.ok || (start && r.status !== 206)) throw Error('Download unavailable');
      await pipeline(r.body, createWriteStream(part, { flags: start ? 'a' : 'w' }));
      break;
    } catch (error) {
      if (attempt === 29) throw error;
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
}
const hash = createHash('sha256');
for await (const chunk of createReadStream(current ? target : part)) hash.update(chunk);
if (hash.digest('hex') !== sha) throw Error('Model checksum mismatch');
if (!current) await rename(part, target);
console.log('Local Qwen model verified');
