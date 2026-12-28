import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
const files = await readdir('public', { recursive: true, withFileTypes: true });
const assets = {};
for (const file of files) {
  if (!file.isFile()) continue;
  const path = file.parentPath + '/' + file.name;
  const route = path.slice('public'.length);
  const type = types[file.name.slice(file.name.lastIndexOf('.'))];
  if (!type) throw new Error(`Missing content type for ${path}`);
  assets[route] = { type, body: await readFile(path, 'utf8') };
}
assets['/'] = assets['/index.html'];

await rm('dist', { recursive: true, force: true });
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
if (existsSync('.openai/hosting.json')) {
  await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
} else {
  console.warn('Note: .openai/hosting.json not found; skipping optional OpenAI hosting manifest copy.');
}
const pairing = await readFile('hosting/pairing.mjs', 'utf8');
const worker = await readFile('hosting/worker.mjs', 'utf8');
await writeFile('dist/server/index.js', `const assets = ${JSON.stringify(assets)};\n${pairing}\n${worker}`);
